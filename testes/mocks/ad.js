// AD falso para testes: conta de serviço + usuários + grupos
const ldap = require('ldapjs');
const BASE = 'dc=pgm,dc=local';
const SERVICO = { dn: 'cn=svc-helpdesk,ou=servicos,dc=pgm,dc=local', senha: 'Servico@123' };
const G = (n) => `CN=${n},OU=Grupos,DC=pgm,DC=local`;
const usuarios = [
  { dn: 'cn=joao rede,ou=usuarios,dc=pgm,dc=local', senha: 'Rede@123', attrs: { cn: 'joao rede', sAMAccountName: 'joao.rede', userPrincipalName: 'joao.rede@pgm.local', mail: 'joao.rede@pgm.local', displayName: 'João da Rede', title: 'Analista Fiscal', memberOf: [G('Usuarios-PGM')], objectClass: 'user' } },
  { dn: 'cn=tecnico rede,ou=usuarios,dc=pgm,dc=local', senha: 'Rede@123', attrs: { cn: 'tecnico rede', sAMAccountName: 'tec.rede', userPrincipalName: 'tec.rede@pgm.local', mail: 'tec.rede@pgm.local', displayName: 'Téo Técnico', memberOf: [G('Usuarios-PGM'), G('TI-Tecnicos')], objectClass: 'user' } },
  { dn: 'cn=sem email,ou=usuarios,dc=pgm,dc=local', senha: 'Rede@123', attrs: { cn: 'sem email', sAMAccountName: 'semmail', displayName: 'Sem Email', objectClass: 'user' } },
  { dn: 'cn=colide,ou=usuarios,dc=pgm,dc=local', senha: 'Rede@123', attrs: { cn: 'colide', sAMAccountName: 'colide', mail: 'carlos@t.local', displayName: 'Colide Email', objectClass: 'user' } },
  { dn: 'cn=ana.vinc,ou=usuarios,dc=pgm,dc=local', senha: 'Rede@123', attrs: { cn: 'ana.vinc', sAMAccountName: 'ana.ad', mail: 'ana.ad@pgm.local', displayName: 'Ana (AD)', memberOf: [G('TI-Tecnicos')], objectClass: 'user' } },
];
const server = ldap.createServer();
server.bind(BASE, (req, res, next) => {
  const dn = req.dn.toString().toLowerCase().replace(/\s*,\s*/g, ',');
  const senha = req.credentials;
  if (dn === SERVICO.dn && senha === SERVICO.senha) { res.end(); return next(); }
  const u = usuarios.find((x) => x.dn === dn);
  if (u && senha && senha === u.senha) { res.end(); return next(); }
  return next(new ldap.InvalidCredentialsError());
});
server.search(BASE, (req, res, next) => {
  for (const u of usuarios) {
    const attrs = {};
    for (const [k, v] of Object.entries(u.attrs)) attrs[k.toLowerCase()] = v;
    if (req.filter.matches(attrs)) res.send({ dn: u.dn, attributes: u.attrs });
  }
  res.end(); return next();
});
server.search('', (req, res, next) => next(new ldap.NoSuchObjectError()));
server.listen(1389, '127.0.0.1', () => console.log('AD falso em ldap://127.0.0.1:1389'));
