import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { access, mkdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';

/**
 * Onde os arquivos (anexos) ficam guardados.
 *  - ARMAZENAMENTO=disco (padrão): pasta UPLOADS_DIR do servidor. Bom para instalação própria.
 *  - ARMAZENAMENTO=s3: qualquer storage compatível com S3 — Supabase Storage, AWS S3,
 *    Cloudflare R2, MinIO. Necessário em hospedagens que apagam o disco a cada deploy.
 * O banco guarda só a "chave" do arquivo; trocar de disco para S3 exige copiar os arquivos.
 */
interface Armazem {
  gravar(chave: string, conteudo: Buffer, tipo: string): Promise<void>;
  ler(chave: string): Promise<Readable | null>;
  apagar(chave: string): Promise<void>;
}

class Disco implements Armazem {
  readonly pasta = resolve(process.env.UPLOADS_DIR ?? join(process.cwd(), 'uploads'));

  private caminho(chave: string) {
    const c = resolve(this.pasta, chave);
    if (!c.startsWith(this.pasta + sep)) throw new Error('Caminho de arquivo inválido');
    return c;
  }

  async gravar(chave: string, conteudo: Buffer) {
    const c = this.caminho(chave);
    await mkdir(dirname(c), { recursive: true });
    await writeFile(c, conteudo);
  }

  async ler(chave: string) {
    const c = this.caminho(chave);
    try {
      await access(c);
    } catch {
      return null;
    }
    return createReadStream(c);
  }

  async apagar(chave: string) {
    await unlink(this.caminho(chave)).catch(() => {});
  }
}

class S3 implements Armazem {
  private readonly bucket = process.env.S3_BUCKET!;
  private readonly cliente = new S3Client({
    endpoint: process.env.S3_ENDPOINT || undefined,
    region: process.env.S3_REGIAO || 'us-east-1',
    forcePathStyle: true, // Supabase, MinIO e R2 usam o bucket no caminho da URL
    credentials: { accessKeyId: process.env.S3_CHAVE_ACESSO!, secretAccessKey: process.env.S3_CHAVE_SECRETA! },
  });

  async gravar(chave: string, conteudo: Buffer, tipo: string) {
    await this.cliente.send(new PutObjectCommand({ Bucket: this.bucket, Key: chave, Body: conteudo, ContentType: tipo }));
  }

  async ler(chave: string) {
    try {
      const r = await this.cliente.send(new GetObjectCommand({ Bucket: this.bucket, Key: chave }));
      return r.Body as Readable;
    } catch (e) {
      if ((e as { name?: string }).name === 'NoSuchKey') return null;
      throw e;
    }
  }

  async apagar(chave: string) {
    await this.cliente.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: chave })).catch(() => {});
  }
}

@Injectable()
export class Armazenamento implements Armazem, OnModuleInit {
  private readonly log = new Logger('Armazenamento');
  private readonly alvo: Armazem;
  readonly tipo: 'disco' | 's3';

  constructor() {
    this.tipo = process.env.ARMAZENAMENTO === 's3' ? 's3' : 'disco';
    if (this.tipo === 's3') {
      const faltando = ['S3_BUCKET', 'S3_CHAVE_ACESSO', 'S3_CHAVE_SECRETA'].filter((v) => !process.env[v]);
      if (faltando.length) throw new Error(`ARMAZENAMENTO=s3 precisa de: ${faltando.join(', ')}`);
    }
    this.alvo = this.tipo === 's3' ? new S3() : new Disco();
  }

  onModuleInit() {
    this.log.log(
      this.tipo === 's3'
        ? `Arquivos no bucket "${process.env.S3_BUCKET}" (${process.env.S3_ENDPOINT ?? 'AWS'})`
        : `Arquivos na pasta ${(this.alvo as Disco).pasta}`,
    );
  }

  gravar(chave: string, conteudo: Buffer, tipo: string) {
    return this.alvo.gravar(chave, conteudo, tipo);
  }
  ler(chave: string) {
    return this.alvo.ler(chave);
  }
  apagar(chave: string) {
    return this.alvo.apagar(chave);
  }
}
