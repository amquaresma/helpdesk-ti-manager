// SMTP falso: aceita login teste/teste123 e grava cada e-mail em caixa.jsonl (ou $CAIXA_EMAIL)
const { SMTPServer } = require('smtp-server');
const fs = require('fs');
const s = new SMTPServer({
  authOptional: false, secure: false, disabledCommands: ['STARTTLS'],
  onAuth(auth, _s, cb) { auth.username === 'teste' && auth.password === 'teste123' ? cb(null, { user: 'teste' }) : cb(new Error('Invalid username or password')); },
  onData(stream, sess, cb) { let d=''; stream.on('data', c=>d+=c); stream.on('end', () => { fs.appendFileSync(process.env.CAIXA_EMAIL || require('path').join(__dirname, 'caixa.jsonl'), JSON.stringify({ para: sess.envelope.rcptTo.map(r=>r.address), dados: d })+'\n'); cb(); }); },
});
s.listen(2525, '127.0.0.1', () => console.log('SMTP falso em 127.0.0.1:2525'));
