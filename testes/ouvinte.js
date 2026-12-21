// uso: node ouvinte.js <token> <segundos> [conversaParaDigitar] -> imprime eventos recebidos em JSON por linha
const { io } = require('socket.io-client');
const [token, seg, digitar, acompanhar] = process.argv.slice(2);
const s = io('http://localhost:3000', { path: '/api/socket.io', auth: { token }, transports: ['websocket'] });
s.on('connect', () => {
  console.log(JSON.stringify({ evento: 'conectado' }));
  if (digitar) s.emit('chat:digitando', digitar);
  if (acompanhar) s.emit('chamado:acompanhar', acompanhar, (r) => console.log(JSON.stringify({ evento: 'acompanhar', dados: r })));
});
s.on('connect_error', (e) => console.log(JSON.stringify({ evento: 'erro', dados: e.message })));
s.on('disconnect', (r) => console.log(JSON.stringify({ evento: 'desconectado', dados: r })));
s.onAny((evento, dados) => console.log(JSON.stringify({ evento, dados })));
setTimeout(() => process.exit(0), Number(seg) * 1000);
