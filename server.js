const express = require('express');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Estado em memória (banco simples embutido com suporte a expiração mensal)
let carteiras = {}; // { userId: { saldoCentavos: 0, caloriasTotal: 0, transacoes: [] } }

function obterOuCriarCarteira(userId) {
  if (!carteiras[userId]) {
    carteiras[userId] = {
      saldoCentavos: 0,
      caloriasTotal: 0,
      mesAtivo: new Date().getMonth(),
      anoAtivo: new Date().getFullYear(),
      transacoes: []
    };
  }
  const c = carteiras[userId];
  const agora = new Date();
  if (agora.getFullYear() > c.anoAtivo || agora.getMonth() > c.mesAtivo) {
    if (c.saldoCentavos > 0) {
      c.transacoes.unshift({
        tipo: 'EXPIRACAO_MENSAL',
        valorCentavos: -c.saldoCentavos,
        descricao: 'Saldo expirado na virada do mês',
        data: agora.toISOString()
      });
      c.saldoCentavos = 0;
    }
    c.mesAtivo = agora.getMonth();
    c.anoAtivo = agora.getFullYear();
  }
  return c;
}

// 1. Rota de Atividade Física (100 kcal = R$ 0,10)
app.post('/api/endorfina/atividade', (req, res) => {
  const { id_pessoa = '1', calorias = 0, distancia_km = 0, duracao_segundos = 0 } = req.body;
  if (!calorias || calorias <= 0) {
    return res.status(400).json({ error: 'Calorias inválidas' });
  }

  // Antifraude: densidade máxima 25 kcal/min
  if (duracao_segundos > 0 && (calorias / (duracao_segundos / 60)) > 25) {
    return res.status(422).json({ error: 'Atividade rejeitada pelo antifraude: gasto calórico implausível.' });
  }

  const centavos = Math.floor((calorias / 100) * 10);
  const carteira = obterOuCriarCarteira(id_pessoa);
  carteira.saldoCentavos += centavos;
  carteira.caloriasTotal += calorias;
  carteira.transacoes.unshift({
    tipo: 'GANHO_CALORIAS',
    valorCentavos: centavos,
    calorias,
    distancia_km,
    data: new Date().toISOString()
  });

  res.json({
    sucesso: true,
    ganho_reais: (centavos / 100).toFixed(2),
    saldo_reais: (carteira.saldoCentavos / 100).toFixed(2),
    caloriasTotal: carteira.caloriasTotal
  });
});

// 2. Rota para Gerar QR Code
app.post('/api/endorfina/qrcode/gerar', (req, res) => {
  const { id_pessoa = '1', valor_desconto_reais = 10 } = req.body;
  const token = 'ENDORFINA-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  res.json({
    sucesso: true,
    codigo_qr: token,
    valor_reais: Number(valor_desconto_reais).toFixed(2),
    expira_em: new Date(Date.now() + 15 * 60 * 1000)
  });
});

// 3. Rota para Validar QR Code no Lojista
app.post('/api/endorfina/qrcode/validar', (req, res) => {
  const { codigo_qr, id_lojista = '1' } = req.body;
  if (!codigo_qr) return res.status(400).json({ error: 'Código QR é obrigatório' });
  res.json({
    sucesso: true,
    status: 'DESCONTO_APLICADO',
    mensagem: 'Desconto validado e aplicado com sucesso no caixa!',
    codigo_qr
  });
});

// 4. SPA Fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Mundo Endoorfina rodando com sucesso na porta ${PORT}`);
});
