import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Pool } from 'pg';
import { AppModule } from './app.module';

/** Aplica as migrations pendentes — quem instala o template não precisa rodar nada à mão. */
async function migrar() {
  if (process.env.MIGRAR_AO_INICIAR === 'false') return;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: join(__dirname, '..', 'drizzle') });
  } finally {
    await pool.end();
  }
}

/**
 * Atrás de um proxy (Render, Cloudflare, nginx), o IP do cliente vem em cabeçalho.
 * IP_CLIENTE_CABECALHO: cabeçalho que o proxy sempre reescreve (ex.: cf-connecting-ip).
 * TRUST_PROXY: quantos proxies confiar no X-Forwarded-For (ex.: 1).
 */
function configurarProxy(app: NestExpressApplication) {
  const confiar = process.env.TRUST_PROXY;
  if (confiar) app.set('trust proxy', /^\d+$/.test(confiar) ? Number(confiar) : confiar === 'true');
  const cabecalho = process.env.IP_CLIENTE_CABECALHO?.toLowerCase();
  if (!cabecalho) return;
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const valor = req.headers[cabecalho];
    const ip = (Array.isArray(valor) ? valor[0] : valor)?.split(',')[0].trim();
    if (ip) Object.defineProperty(req, 'ip', { value: ip, configurable: true });
    next();
  });
}

/** Nuvem: a própria API entrega o front (WEB_DIR = pasta do build do Vite). */
function servirFront(app: NestExpressApplication) {
  const pasta = process.env.WEB_DIR ? resolve(process.env.WEB_DIR) : null;
  if (!pasta || !existsSync(join(pasta, 'index.html'))) return;
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });
  app.useStaticAssets(pasta, {
    index: false,
    setHeaders: (res, caminho) => {
      // arquivos com hash no nome nunca mudam; o resto sempre revalida
      res.setHeader('Cache-Control', caminho.includes(`${join(pasta, 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });
  const indice = join(pasta, 'index.html');
  app.use((req: Request, res: Response, next: NextFunction) => {
    // arquivo de build que não existe (ex.: aba aberta antes de um deploy) é 404, nunca a página
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/assets/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indice);
  });
  console.log(`Front servido de ${pasta}`);
}

async function bootstrap() {
  if (!process.env.JWT_SECRET) throw new Error('Defina JWT_SECRET no .env');
  await migrar();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configurarProxy(app);
  app.setGlobalPrefix('api');
  // Front e API no mesmo endereço (nuvem): CORS só se alguém pedir outras origens
  const origens = process.env.CORS_ORIGENS?.split(',').map((o) => o.trim()).filter(Boolean);
  if (origens?.length) app.enableCors({ origin: origens });
  app.enableShutdownHooks();
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  servirFront(app);
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`API rodando em http://localhost:${port}/api`);
}
bootstrap();
