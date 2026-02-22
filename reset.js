//estava com problemas com a API, nao sabia se era o polling, pensei em usar o webhook mas antes testei limpar o banco e criar um novo bot do zero, e isso resolveu o problema, então esse código é para limpar o banco e criar um novo bot do zero, se você quiser usar o mesmo bot, basta criar um novo token e substituir no código, ou se quiser usar o mesmo token, basta limpar o banco que ele vai funcionar normalmente.
const express = require("express");
const sqlite3 = require("sqlite3").verbose();
const TelegramBot = require("node-telegram-bot-api");
const cors = require("cors");

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static("public"));

const db = new sqlite3.Database("./database.db");
//
// Cria tabelas
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS status_atual (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tecnico_nome TEXT,
      numero_os TEXT,
      cliente TEXT,
      localidade TEXT,
      status TEXT,
      latitude REAL,
      longitude REAL,
      atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telegram_id TEXT UNIQUE,
      nome TEXT,
      username TEXT,
      tipo TEXT
    )
  `);
});

app.post("/atualizar", (req, res) => {
  const {
    tecnico_nome,
    numero_os,
    cliente,
    localidade,
    status,
    latitude,
    longitude
  } = req.body;

  db.run(
    `DELETE FROM status_atual WHERE tecnico_nome = ?`,
    [tecnico_nome],
    (err) => {
      if (err) return res.status(500).json({ erro: err.message });
      
      db.run(
        `INSERT INTO status_atual 
        (tecnico_nome, numero_os, cliente, localidade, status, latitude, longitude) 
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          tecnico_nome,
          numero_os,
          cliente,
          localidade,
          status,
          latitude,
          longitude
        ],
        (err) => {
          if (err) return res.status(500).json({ erro: err.message });
          res.json({ sucesso: true });
        }
      );
    }
  );
});

const TOKEN = "7955664262:AAFeK6c6vzq-lNoRZALzHVx0PkQx-A2hggg";
let bot = null;
let botConectado = false;
let tentativaReconexao = 0;

// Função para iniciar o bot com reconexão automática
function iniciarBot() {
  console.log("🔄 Iniciando bot...");
  
  try {
    // Para qualquer instância anterior
    if (bot) {
      try {
        bot.stopPolling();
      } catch (e) {
        // Ignora erro ao parar
      }
    }

    // Cria nova instância com timeout maior
    bot = new TelegramBot(TOKEN, { 
      polling: true,
      polling: {
        interval: 2000, // Aumenta intervalo
        autoStart: true,
        params: {
          timeout: 30 // Timeout maior
        }
      },
      request: {
        timeout: 30000 // 30 segundos de timeout
      }
    });

    console.log("✅ Bot criado, configurando handlers...");
    
    // Evento de erro no polling
    bot.on('polling_error', (error) => {
      console.error('❌ Erro de polling:', error.message);
      
      if (error.code === 'EFATAL' || error.message.includes('ECONNRESET')) {
        console.log('⚠️ Erro fatal de conexão. Tentando reconectar em 5s...');
        botConectado = false;
        
        setTimeout(() => {
          tentativaReconexao++;
          console.log(`🔄 Tentativa de reconexão #${tentativaReconexao}`);
          iniciarBot();
        }, 5000);
      }
    });

    // Evento de erro na API
    bot.on('error', (error) => {
      console.error('❌ Erro no bot:', error);
    });

    // Quando o bot conectar
    bot.on('polling_start', () => {
      console.log('📡 Polling iniciado com sucesso!');
      botConectado = true;
      tentativaReconexao = 0;
    });

    // Webhook error
    bot.on('webhook_error', (error) => {
      console.error('❌ Erro de webhook:', error);
    });

    // Teste simples
    bot.onText(/\/ping/, (msg) => {
      bot.sendMessage(msg.chat.id, '🏓 Pong! Bot funcionando perfeitamente!');
    });

    // Configurar todos os comandos
    configurarComandos();
    
    console.log("✅ Handlers configurados");

  } catch (error) {
    console.error('❌ Erro ao iniciar bot:', error);
    console.log('🔄 Tentando novamente em 10 segundos...');
    setTimeout(iniciarBot, 10000);
  }
}

// Configuração dos comandos
function configurarComandos() {
  // Estado das conversas
  let estados = {};

  const statusMap = {
    deslocamento: "Em deslocamento",
    atendimento: "Em atendimento",
    finalizado: "Finalizado"
  };

  // Comando /start
  bot.onText(/\/start/, (msg) => {
    console.log(`Comando /start de ${msg.from.id}`);
    bot.sendMessage(msg.chat.id, 
      "👋 Bem-vindo ao Radar de Campo!\n\n" +
      "Use /menu para ver os comandos disponíveis.\n" +
      "Use /ping para testar a conexão."
    );
  });

  // Comando /menu
  bot.onText(/\/menu/, (msg) => {
    console.log(`Comando /menu de ${msg.from.id}`);
    
    db.get(
      "SELECT tipo FROM usuarios WHERE telegram_id = ?",
      [msg.from.id.toString()],
      (err, row) => {
        if (err) {
          console.error(err);
          return bot.sendMessage(msg.chat.id, "❌ Erro ao verificar usuário.");
        }
        
        if (!row) {
          return bot.sendMessage(msg.chat.id, 
            "❌ Usuário não autorizado.\n" +
            "ID: " + msg.from.id + "\n" +
            "Contate o administrador."
          );
        }

        let resposta = "📋 *Comandos disponíveis:*\n\n";
        
        if (row.tipo === "campo") {
          resposta += "👷 *Técnico de Campo*\n";
          resposta += "/iniciar - Atualizar status\n";
          resposta += "/meustatus - Ver meu status\n";
        } else if (row.tipo === "suporte") {
          resposta += "🛠 *Suporte*\n";
          resposta += "/ativos - Ver técnicos ativos\n";
          resposta += "/status [nome] - Ver técnico específico\n";
          resposta += "/ajuda - Falar com suporte\n";
        }

        bot.sendMessage(msg.chat.id, resposta, { parse_mode: "Markdown" });
      }
    );
  });

  // Comando /iniciar
  bot.onText(/\/iniciar/, (msg) => {
    console.log(`Comando /iniciar de ${msg.from.id}`);
    
    db.get(
      "SELECT tipo FROM usuarios WHERE telegram_id = ?",
      [msg.from.id.toString()],
      (err, row) => {
        if (!row || row.tipo !== "campo") {
          return bot.sendMessage(msg.chat.id, "❌ Apenas técnicos de campo podem usar este comando.");
        }

        const keyboard = {
          reply_markup: {
            inline_keyboard: [
              [{ text: "🚗 Em deslocamento", callback_data: "status_deslocamento" }],
              [{ text: "🛠 Em atendimento", callback_data: "status_atendimento" }],
              [{ text: "✅ Finalizado", callback_data: "status_finalizado" }]
            ]
          }
        };

        bot.sendMessage(msg.chat.id, "📌 Escolha seu status:", keyboard);
      }
    );
  });

  // Comando /status
  bot.onText(/\/status (.+)/, (msg, match) => {
    const nome = match[1];
    console.log(`Comando /status ${nome} de ${msg.from.id}`);

    db.get(
      `SELECT * FROM status_atual WHERE tecnico_nome = ?`,
      [nome],
      (err, row) => {
        if (!row) {
          return bot.sendMessage(msg.chat.id, "❌ Técnico não encontrado.");
        }

        const resposta = `
📍 *${row.tecnico_nome}*
Status: ${row.status}
O.S: ${row.numero_os}
Cliente: ${row.cliente}
Localidade: ${row.localidade}
Atualizado: ${row.atualizado_em}

[Ver no mapa](https://maps.google.com/?q=${row.latitude},${row.longitude})
        `;

        bot.sendMessage(msg.chat.id, resposta, { parse_mode: "Markdown" });
      }
    );
  });

  // Comando /ativos
  bot.onText(/\/ativos/, (msg) => {
    console.log(`Comando /ativos de ${msg.from.id}`);
    
    db.all("SELECT * FROM status_atual ORDER BY tecnico_nome", [], (err, rows) => {
      if (!rows || rows.length === 0) {
        return bot.sendMessage(msg.chat.id, "📭 Nenhum técnico ativo no momento.");
      }

      let resposta = "📡 *Técnicos no dia:*\n\n";
      rows.forEach(t => {
        resposta += `👷 *${t.tecnico_nome}*\n`;
        resposta += `Status: ${t.status}\n`;
        resposta += `O.S: ${t.numero_os}\n`;
        resposta += `Localidade: ${t.localidade}\n\n`;
      });

      bot.sendMessage(msg.chat.id, resposta, { parse_mode: "Markdown" });
    });
  });

  // Comando /ajuda
  bot.onText(/\/ajuda/, (msg) => {
    console.log(`Comando /ajuda de ${msg.from.id}`);
    
    db.all(
      "SELECT nome, username FROM usuarios WHERE tipo = 'suporte'",
      [],
      (err, rows) => {
        if (!rows || rows.length === 0) {
          return bot.sendMessage(msg.chat.id, "❌ Nenhum suporte disponível no momento.");
        }

        const botoes = rows.map(s => [{
          text: s.nome,
          callback_data: "suporte_" + s.nome
        }]);

        bot.sendMessage(msg.chat.id, "👥 Escolha o suporte:", {
          reply_markup: {
            inline_keyboard: botoes
          }
        });
      }
    );
  });

  // Callback queries
  bot.on("callback_query", (query) => {
    const chatId = query.message.chat.id;
    const data = query.data;
    
    bot.answerCallbackQuery(query.id);
    console.log(`Callback: ${data} de ${query.from.id}`);

    if (data.startsWith("status_")) {
      const statusKey = data.replace("status_", "");
      const statusTexto = statusMap[statusKey] || statusKey;
      
      estados[chatId] = {
        status: statusTexto,
        step: 'os',
        userId: query.from.id,
        userName: query.from.first_name
      };

      return bot.sendMessage(chatId, "📝 Digite o número do chamado (OS):");
    }

    if (data.startsWith("suporte_")) {
      const nome = data.replace("suporte_", "");

      db.get(
        "SELECT username FROM usuarios WHERE nome = ?",
        [nome],
        (err, row) => {
          if (!row) {
            return bot.sendMessage(chatId, "❌ Suporte não encontrado.");
          }

          bot.sendMessage(
            chatId,
            `💬 Falar com *${nome}*:\nhttps://t.me/${row.username}`,
            { parse_mode: "Markdown" }
          );
        }
      );
    }
  });

  // Mensagens normais (não comandos)
  bot.on("message", (msg) => {
    // Ignora comandos
    if (msg.text && msg.text.startsWith('/')) {
      return;
    }

    const chatId = msg.chat.id;
    const estado = estados[chatId];
    
    if (!estado) return;

    // Se recebeu localização
    if (msg.location) {
      console.log(`Localização recebida de ${msg.from.first_name}`);
      
      db.serialize(() => {
        db.run(
          `DELETE FROM status_atual WHERE tecnico_nome = ?`,
          [msg.from.first_name],
          function(err) {
            if (err) {
              console.error(err);
              return bot.sendMessage(chatId, "❌ Erro ao atualizar. Tente novamente.");
            }

            db.run(
              `INSERT INTO status_atual 
              (tecnico_nome, numero_os, cliente, localidade, status, latitude, longitude)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [
                msg.from.first_name,
                estado.os,
                estado.cliente,
                estado.localidade,
                estado.status,
                msg.location.latitude,
                msg.location.longitude
              ],
              function(err) {
                if (err) {
                  console.error(err);
                  return bot.sendMessage(chatId, "❌ Erro ao salvar. Tente novamente.");
                }

                bot.sendMessage(chatId, "✅ Status atualizado com sucesso!", {
                  reply_markup: { remove_keyboard: true }
                });
                
                delete estados[chatId];
              }
            );
          }
        );
      });
      return;
    }

    // Processa texto baseado no step
    if (estado.step === 'os') {
      estado.os = msg.text;
      estado.step = 'cliente';
      bot.sendMessage(chatId, "👤 Digite o nome do cliente:");
    }
    else if (estado.step === 'cliente') {
      estado.cliente = msg.text;
      estado.step = 'localidade';
      bot.sendMessage(chatId, "📍 Digite a localidade:");
    }
    else if (estado.step === 'localidade') {
      estado.localidade = msg.text;
      estado.step = 'localizacao';
      
      bot.sendMessage(chatId, "📱 Envie sua localização", {
        reply_markup: {
          keyboard: [[{ text: "📍 Enviar localização", request_location: true }]],
          resize_keyboard: true,
          one_time_keyboard: true
        }
      });
    }
  });
}

// Inicia o bot
console.log("🚀 Iniciando aplicação...");
iniciarBot();

// Rota para verificar status
app.get('/status', (req, res) => {
  res.json({ 
    status: 'online',
    bot: botConectado ? 'conectado' : 'desconectado',
    tentativas: tentativaReconexao,
    timestamp: new Date()
  });
});

// Rota para forçar reconexão
app.post('/reconectar', (req, res) => {
  console.log("🔄 Forçando reconexão do bot...");
  iniciarBot();
  res.json({ mensagem: "Tentando reconectar..." });
});

app.listen(3000, () => {
  console.log("🌐 Servidor HTTP rodando na porta 3000");
  console.log("📊 Acesse http://localhost:3000/status para verificar o bot");
});