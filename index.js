const express = require("express");
const sqlite3 = require("sqlite3").verbose();
const TelegramBot = require("node-telegram-bot-api");
const cors = require("cors");
const https = require('https');
const dns = require('dns');
require('dotenv').config();
// FORÇAR IPv4
dns.setDefaultResultOrder('ipv4first');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static("public"));

// Substitua pelo token do seu bot
const TOKEN = process.env.TELEGRAM_TOKEN;

// Configurar agente HTTPS com IPv4, por que minha rede interna estava tendo problemas com a api do telegram, so forçando o uso do IPv4 para resolver isso, se você não tiver esse problema, pode remover essa parte e usar a configuração normal do bot.  
const httpsAgent = new https.Agent({ family: 4 });


const bot = new TelegramBot(TOKEN, { 
  polling: true,
  request: {
    agent: httpsAgent
  }
});

console.log("🤖 Bot iniciado com IPv4 forçado");

const db = new sqlite3.Database("./database.db");

// Criar tabelas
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

  // Inserir admin_id
  db.run(`INSERT OR IGNORE INTO usuarios (telegram_id, nome, tipo) VALUES (?, ?, ?)`,
    [process.env.ADMIN_ID, 'Admin', 'admin']);
});


let estados = {};

// Mapeamento de status
const statusMap = {
  deslocamento: "Em deslocamento",
  atendimento: "Em atendimento",
  finalizado: "Finalizado"
};

// ==================== FUNÇÕES ====================

function mostrarMenuPrincipal(chatId, user) {
  db.get("SELECT tipo FROM usuarios WHERE telegram_id = ?", [user.id.toString()], (err, row) => {
    
    if (!row) {
      return bot.sendMessage(chatId, 
        `👋 Olá, ${user.first_name}!\n\n` +
        `❌ Você não está cadastrado.\n` +
        `ID: \`${user.id}\`\n` +
        `Envie este ID para o admin.`, { parse_mode: 'Markdown' });
    }

    let texto = `👋 Olá, *${user.first_name}*\n`;
    texto += `Tipo: ${getTipoEmoji(row.tipo)} ${row.tipo}\n\n`;
    texto += `📋 *Menu Principal*`;

    const keyboard = { inline_keyboard: [] };

    // Botões básicos para todos
    keyboard.inline_keyboard.push(
      [{ text: "❓ Ajuda", callback_data: "ajuda" }],
      [{ text: "🏓 Ping", callback_data: "ping" }]
    );

   
    if (row.tipo === 'admin') {
      keyboard.inline_keyboard.push(
        [{ text: "👷 Atuar como Técnico", callback_data: "iniciar_status" }],
        [{ text: "📊 Meu Status (Técnico)", callback_data: "meu_status" }],
        [{ text: "📡 Técnicos Ativos", callback_data: "ver_ativos" }],
        [{ text: "👥 Listar Técnicos", callback_data: "listar_tecnicos" }],
        [{ text: "💬 Falar com Suporte", callback_data: "falar_suporte" }],
        [{ text: "💬 Falar com Técnico", callback_data: "listar_tecnicos_contato" }],
        [{ text: "👥 Listar Todos Usuários", callback_data: "listar_usuarios" }],
        [{ text: "⚙️ Painel Admin", callback_data: "admin_panel" }]
      );
    }
    // TÉCNICO
    else if (row.tipo === 'campo') {
      keyboard.inline_keyboard.push(
        [{ text: "🚗 Iniciar Atualização", callback_data: "iniciar_status" }],
        [{ text: "📊 Meu Status", callback_data: "meu_status" }],
        [{ text: "💬 Falar com Suporte", callback_data: "falar_suporte" }]
      );
    }
    // SUPORTE
    else if (row.tipo === 'suporte') {
      keyboard.inline_keyboard.push(
        [{ text: "📡 Técnicos Ativos", callback_data: "ver_ativos" }],
        [{ text: "👥 Listar Técnicos", callback_data: "listar_tecnicos" }],
        [{ text: "💬 Falar com Suporte", callback_data: "falar_suporte" }],
        [{ text: "💬 Falar com Técnico", callback_data: "listar_tecnicos_contato" }]
      );
    }

    bot.sendMessage(chatId, texto, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    });
  });
}

function getTipoEmoji(tipo) {
  const emojis = {
    'admin': '👑',
    'suporte': '🛠',
    'campo': '👷'
  };
  return emojis[tipo] || '❓';
}

function formatarStatus(row) {
  return `📍 *${row.tecnico_nome}*
Status: ${row.status}
O.S: ${row.numero_os}
Cliente: ${row.cliente}
Localidade: ${row.localidade}
Atualizado: ${row.atualizado_em}`;
}

// ==================== COMANDOS ====================

bot.onText(/\/start/, (msg) => {
  mostrarMenuPrincipal(msg.chat.id, msg.from);
});

bot.onText(/\/menu/, (msg) => {
  mostrarMenuPrincipal(msg.chat.id, msg.from);
});

bot.onText(/\/ping/, (msg) => {
  bot.sendMessage(msg.chat.id, "🏓 Pong!");
});

bot.onText(/\/ajuda/, (msg) => {
  mostrarAjuda(msg.chat.id);
});

function mostrarAjuda(chatId) {
  const texto = `❓ *Ajuda - Comandos Disponíveis*

*Para todos:*
/ping - Testar conexão
/menu - Menu principal
/ajuda - Esta mensagem

*Para técnicos:*
/iniciar - Atualizar status
/meustatus - Ver meu status

*Para suporte:*
/ativos - Ver técnicos ativos
/listar - Listar todos técnicos
/falar - Falar com suporte

*Para admin:*
/admin - Painel administrativo
(tem acesso a todas funções)`;

  bot.sendMessage(chatId, texto, { parse_mode: 'Markdown' });
}

// ==================== CALLBACKS ====================

bot.on('callback_query', (query) => {
  const chatId = query.message.chat.id;
  const userId = query.from.id;
  const data = query.data;
  const messageId = query.message.message_id;

  bot.answerCallbackQuery(query.id)
    .then(() => {
      
      if (data === 'ping') {
        return bot.sendMessage(chatId, "🏓 Pong!");
      }

      if (data === 'ajuda') {
        return mostrarAjuda(chatId);
      }

      if (data === 'menu_principal') {
        return mostrarMenuPrincipal(chatId, query.from);
      }

      // ========== PAINEL ADMIN ==========
      if (data === 'admin_panel') {
        return mostrarPainelAdmin(chatId, userId);
      }

      if (data === 'listar_usuarios') {
        return listarTodosUsuarios(chatId);
      }

      if (data === 'admin_add_usuario') {
        estados[chatId] = { 
          userId: userId,
          action: 'add_usuario_step1' 
        };
        return bot.sendMessage(chatId, "📝 Digite o ID do Telegram do usuário:");
      }

      if (data === 'admin_remove_usuario') {
        return mostrarUsuariosParaRemover(chatId);
      }

      if (data.startsWith('confirm_remove_')) {
        const idToRemove = data.replace('confirm_remove_', '');
        return removerUsuario(chatId, userId, idToRemove);
      }

      // ========== SELEÇÃO DE TIPO PARA NOVO USUÁRIO ==========
      if (data.startsWith('set_type_')) {
        const tipo = data.replace('set_type_', '');
        const estado = estados[chatId];
        
        if (estado && estado.action === 'add_usuario_step2') {
          estado.tipo = tipo;
          estado.action = 'add_usuario_step3';
          return bot.sendMessage(chatId, "📝 Digite o nome do usuário:");
        }
        return;
      }

      // ========== LISTAR TÉCNICOS ==========
      if (data === 'listar_tecnicos') {
        return listarTecnicosComStatus(chatId);
      }

      if (data === 'listar_tecnicos_contato') {
        return listarTecnicosParaContato(chatId);
      }

      if (data === 'falar_suporte') {
        return listarSuportes(chatId);
      }

      if (data.startsWith('suporte_')) {
        const suporteId = data.replace('suporte_', '');
        return contatarSuporte(chatId, suporteId);
      }

      if (data.startsWith('tecnico_')) {
        const tecnicoRef = data.replace('tecnico_', '');
        return contatarTecnico(chatId, tecnicoRef);
      }

      if (data.startsWith('ver_status_')) {
        const tecnicoNome = data.replace('ver_status_', '');
        return verStatusTecnico(chatId, tecnicoNome);
      }

      // ========== FLUXO DE STATUS ==========
      if (data === 'iniciar_status') {
        db.get("SELECT tipo FROM usuarios WHERE telegram_id = ?", [userId.toString()], (err, row) => {
          if (!row || (row.tipo !== 'campo' && row.tipo !== 'admin')) {
            return bot.sendMessage(chatId, "❌ Apenas técnicos podem usar esta função.");
          }

          const keyboard = {
            reply_markup: {
              inline_keyboard: [
                [{ text: "🚗 Em deslocamento", callback_data: "status_deslocamento" }],
                [{ text: "🛠 Em atendimento", callback_data: "status_atendimento" }],
                [{ text: "✅ Finalizado", callback_data: "status_finalizado" }],
                [{ text: "🔙 Voltar", callback_data: "menu_principal" }]
              ]
            }
          };

          bot.editMessageText("📌 Escolha o status:", {
            chat_id: chatId,
            message_id: messageId,
            ...keyboard
          }).catch(() => {
            bot.sendMessage(chatId, "📌 Escolha o status:", keyboard);
          });
        });
        return;
      }

      if (data.startsWith('status_')) {
        const statusKey = data.replace('status_', '');
        const statusTexto = statusMap[statusKey] || statusKey;
        
        estados[chatId] = {
          status: statusTexto,
          step: 'os'
        };

        bot.sendMessage(chatId, "📝 Digite o número da OS:");
        return;
      }

      if (data === 'ver_ativos') {
        db.all("SELECT * FROM status_atual ORDER BY tecnico_nome", [], (err, rows) => {
          if (!rows || rows.length === 0) {
            return bot.sendMessage(chatId, "📭 Nenhum técnico ativo.");
          }

          let resposta = "📡 *Técnicos Ativos*\n\n";
          const keyboard = { inline_keyboard: [] };

          rows.forEach(t => {
            resposta += `👷 *${t.tecnico_nome}*\n`;
            resposta += `Status: ${t.status}\n`;
            resposta += `O.S: ${t.numero_os}\n`;
            resposta += `Local: ${t.localidade}\n\n`;

            if (t.latitude && t.longitude) {
              keyboard.inline_keyboard.push([{
                text: `📍 Ver ${t.tecnico_nome} no mapa`,
                url: `https://maps.google.com/?q=${t.latitude},${t.longitude}`
              }]);
            }
            
            keyboard.inline_keyboard.push([{
              text: `💬 Falar com ${t.tecnico_nome}`,
              callback_data: `tecnico_${t.tecnico_nome}`
            }]);
          });

          keyboard.inline_keyboard.push([{ text: "🔙 Voltar", callback_data: "menu_principal" }]);

          bot.editMessageText(resposta, {
            chat_id: chatId,
            message_id: messageId,
            parse_mode: 'Markdown',
            reply_markup: keyboard
          }).catch(() => {
            bot.sendMessage(chatId, resposta, {
              parse_mode: 'Markdown',
              reply_markup: keyboard
            });
          });
        });
        return;
      }

      if (data === 'meu_status') {
        db.get("SELECT * FROM status_atual WHERE tecnico_nome = ?", [query.from.first_name], (err, row) => {
          if (!row) {
            return bot.sendMessage(chatId, "📭 Você não tem status ativo.");
          }

          const resposta = formatarStatus(row);
          
          const keyboard = { inline_keyboard: [] };
          
          if (row.latitude && row.longitude) {
            keyboard.inline_keyboard.push([{
              text: "📍 Ver no mapa",
              url: `https://maps.google.com/?q=${row.latitude},${row.longitude}`
            }]);
          }
          
          keyboard.inline_keyboard.push([{ text: "🔙 Voltar", callback_data: "menu_principal" }]);

          bot.editMessageText(resposta, {
            chat_id: chatId,
            message_id: messageId,
            parse_mode: 'Markdown',
            reply_markup: keyboard
          }).catch(() => {
            bot.sendMessage(chatId, resposta, {
              parse_mode: 'Markdown',
              reply_markup: keyboard
            });
          });
        });
        return;
      }
    })
    .catch(err => {
      console.log("Erro no callback:", err.message);
    });
});

// ==================== FUNÇÕES ADMIN ====================

function mostrarPainelAdmin(chatId, userId) {
  db.get("SELECT tipo FROM usuarios WHERE telegram_id = ?", [userId.toString()], (err, row) => {
    if (!row || row.tipo !== 'admin') {
      return bot.sendMessage(chatId, "❌ Acesso negado. Apenas admin.");
    }

    const keyboard = {
      inline_keyboard: [
        [{ text: "👥 Listar Todos Usuários", callback_data: "listar_usuarios" }],
        [{ text: "➕ Adicionar Usuário", callback_data: "admin_add_usuario" }],
        [{ text: "➖ Remover Usuário", callback_data: "admin_remove_usuario" }],
        [{ text: "🔙 Voltar", callback_data: "menu_principal" }]
      ]
    };

    bot.sendMessage(chatId, "⚙️ *Painel Administrativo*\nEscolha uma opção:", {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    });
  });
}

function listarTodosUsuarios(chatId) {
  db.all("SELECT * FROM usuarios ORDER BY tipo, nome", [], (err, rows) => {
    if (err) {
      return bot.sendMessage(chatId, "❌ Erro ao listar usuários.");
    }

    let resposta = "📋 *Todos os Usuários*\n\n";
    
    const admin = rows.filter(r => r.tipo === 'admin');
    const suporte = rows.filter(r => r.tipo === 'suporte');
    const campo = rows.filter(r => r.tipo === 'campo');
    
    if (admin.length > 0) {
      resposta += "👑 *Admins:*\n";
      admin.forEach(r => resposta += `   - ${r.nome} (ID: \`${r.telegram_id}\`)\n`);
    }
    
    if (suporte.length > 0) {
      resposta += "\n🛠 *Suportes:*\n";
      suporte.forEach(r => {
        resposta += `   - ${r.nome} (ID: \`${r.telegram_id}\`)`;
        if (r.username) resposta += ` @${r.username}`;
        resposta += "\n";
      });
    }
    
    if (campo.length > 0) {
      resposta += "\n👷 *Técnicos:*\n";
      campo.forEach(r => {
        resposta += `   - ${r.nome} (ID: \`${r.telegram_id}\`)`;
        if (r.username) resposta += ` @${r.username}`;
        resposta += "\n";
      });
    }
    
    resposta += `\nTotal: ${rows.length} usuários`;

    const keyboard = {
      inline_keyboard: [
        [{ text: "🔙 Voltar", callback_data: "admin_panel" }]
      ]
    };

    bot.sendMessage(chatId, resposta, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    });
  });
}

function listarTecnicosComStatus(chatId) {
  db.all("SELECT * FROM usuarios WHERE tipo = 'campo' OR tipo = 'admin' ORDER BY nome", [], (err, rows) => {
    if (!rows || rows.length === 0) {
      return bot.sendMessage(chatId, "📭 Nenhum técnico cadastrado.");
    }

    let resposta = "👷 *Técnicos Cadastrados*\n\n";
    const keyboard = { inline_keyboard: [] };

    rows.forEach(t => {
      resposta += `${getTipoEmoji(t.tipo)} *${t.nome}*\n`;
      keyboard.inline_keyboard.push([{
        text: `📊 Ver status de ${t.nome}`,
        callback_data: `ver_status_${t.nome}`
      }]);
    });

    keyboard.inline_keyboard.push([{ text: "🔙 Voltar", callback_data: "menu_principal" }]);

    bot.sendMessage(chatId, resposta, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    });
  });
}

function listarTecnicosParaContato(chatId) {
  db.all("SELECT * FROM usuarios WHERE tipo = 'campo' OR tipo = 'admin' ORDER BY nome", [], (err, rows) => {
    if (!rows || rows.length === 0) {
      return bot.sendMessage(chatId, "📭 Nenhum técnico cadastrado.");
    }

    let resposta = "👷 *Técnicos Disponíveis para Contato*\n\n";
    const keyboard = { inline_keyboard: [] };

    rows.forEach(t => {
      keyboard.inline_keyboard.push([{
        text: `💬 Falar com ${t.nome}`,
        callback_data: `tecnico_${t.telegram_id}`
      }]);
    });

    keyboard.inline_keyboard.push([{ text: "🔙 Voltar", callback_data: "menu_principal" }]);

    bot.sendMessage(chatId, resposta, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    });
  });
}

function listarSuportes(chatId) {
  db.all("SELECT * FROM usuarios WHERE tipo = 'suporte' OR tipo = 'admin'", [], (err, rows) => {
    if (!rows || rows.length === 0) {
      return bot.sendMessage(chatId, "❌ Nenhum suporte disponível.");
    }

    let texto = "👥 *Suportes Disponíveis*\n\n";
    const keyboard = { inline_keyboard: [] };

    rows.forEach(s => {
      texto += `${getTipoEmoji(s.tipo)} *${s.nome}*\n`;
      keyboard.inline_keyboard.push([{
        text: `💬 Falar com ${s.nome}`,
        callback_data: `suporte_${s.telegram_id}`
      }]);
    });

    keyboard.inline_keyboard.push([{ text: "🔙 Voltar", callback_data: "menu_principal" }]);

    bot.sendMessage(chatId, texto, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    });
  });
}

function verStatusTecnico(chatId, tecnicoNome) {
  db.get("SELECT * FROM status_atual WHERE tecnico_nome = ?", [tecnicoNome], (err, row) => {
    if (!row) {
      return bot.sendMessage(chatId, `📭 ${tecnicoNome} não tem status ativo no momento.`);
    }

    const resposta = formatarStatus(row);
    
    const keyboard = { inline_keyboard: [] };
    
    if (row.latitude && row.longitude) {
      keyboard.inline_keyboard.push([{
        text: "📍 Ver no mapa",
        url: `https://maps.google.com/?q=${row.latitude},${row.longitude}`
      }]);
    }
    
    keyboard.inline_keyboard.push([{ text: "🔙 Voltar", callback_data: "listar_tecnicos" }]);

    bot.sendMessage(chatId, resposta, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    });
  });
}

function contatarSuporte(chatId, suporteId) {
  db.get("SELECT nome, username, telegram_id FROM usuarios WHERE telegram_id = ?", [suporteId], (err, suporte) => {
    if (!suporte) {
      return bot.sendMessage(chatId, "❌ Suporte não encontrado.");
    }

    let texto = `💬 *Contato com Suporte*\n\n`;
    texto += `Nome: *${suporte.nome}*\n`;
    
    if (suporte.username) {
      texto += `Username: @${suporte.username}\n`;
      texto += `[Clique aqui para conversar](https://t.me/${suporte.username})`;
    } else {
      texto += `ID: \`${suporte.telegram_id}\`\n`;
      texto += `Para conversar, peça para o suporte te adicionar ou use o ID acima.`;
    }

    const keyboard = {
      inline_keyboard: [
        [{ text: "🔙 Voltar", callback_data: "falar_suporte" }]
      ]
    };

    bot.sendMessage(chatId, texto, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    });
  });
}

function contatarTecnico(chatId, tecnicoRef) {
  let query;
  let param;
  
  if (tecnicoRef.match(/^\d+$/)) {
    query = "SELECT nome, username, telegram_id FROM usuarios WHERE telegram_id = ?";
    param = tecnicoRef;
  } else {
    query = "SELECT nome, username, telegram_id FROM usuarios WHERE nome = ?";
    param = tecnicoRef;
  }
  
  db.get(query, [param], (err, tecnico) => {
    if (!tecnico) {
      return bot.sendMessage(chatId, "❌ Técnico não encontrado.");
    }

    let texto = `💬 *Contato com Técnico*\n\n`;
    texto += `Nome: *${tecnico.nome}*\n`;
    
    if (tecnico.username) {
      texto += `Username: @${tecnico.username}\n`;
      texto += `[Clique aqui para conversar](https://t.me/${tecnico.username})`;
    } else {
      texto += `ID: \`${tecnico.telegram_id}\`\n`;
      texto += `Para conversar, peça para o técnico te adicionar ou use o ID acima.`;
    }

    const keyboard = {
      inline_keyboard: [
        [{ text: "🔙 Voltar", callback_data: "listar_tecnicos_contato" }]
      ]
    };

    bot.sendMessage(chatId, texto, {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    });
  });
}

function mostrarUsuariosParaRemover(chatId) {
  db.all("SELECT * FROM usuarios WHERE telegram_id != '983492108' ORDER BY tipo, nome", [], (err, rows) => {
    if (!rows || rows.length === 0) {
      return bot.sendMessage(chatId, "📭 Nenhum usuário para remover.");
    }

    const keyboard = { inline_keyboard: [] };

    rows.forEach(user => {
      const emoji = getTipoEmoji(user.tipo);
      keyboard.inline_keyboard.push([{
        text: `${emoji} ${user.nome}`,
        callback_data: `confirm_remove_${user.telegram_id}`
      }]);
    });

    keyboard.inline_keyboard.push([{ text: "🔙 Cancelar", callback_data: "admin_panel" }]);

    bot.sendMessage(chatId, "🗑 *Selecione o usuário para remover:*", {
      parse_mode: 'Markdown',
      reply_markup: keyboard
    });
  });
}

function removerUsuario(chatId, adminId, userIdToRemove) {
  db.get("SELECT tipo FROM usuarios WHERE telegram_id = ?", [adminId.toString()], (err, admin) => {
    if (!admin || admin.tipo !== 'admin') {
      return bot.sendMessage(chatId, "❌ Acesso negado.");
    }

    if (userIdToRemove === adminId.toString()) {
      return bot.sendMessage(chatId, "❌ Você não pode remover a si mesmo.");
    }

    db.run("DELETE FROM usuarios WHERE telegram_id = ?", [userIdToRemove], (err) => {
      if (err) {
        bot.sendMessage(chatId, "❌ Erro ao remover usuário.");
      } else {
        bot.sendMessage(chatId, "✅ Usuário removido com sucesso!");
      }
      mostrarPainelAdmin(chatId, adminId);
    });
  });
}

// ==================== MENSAGENS ====================

bot.on('message', (msg) => {
  if (msg.text && msg.text.startsWith('/')) {
    return;
  }

  const chatId = msg.chat.id;
  const estado = estados[chatId];
  
  if (!estado) return;

  // ========== FLUXO DE ADICIONAR USUÁRIO ==========
  if (estado.action === 'add_usuario_step1') {
    estado.telegram_id = msg.text;
    estado.action = 'add_usuario_step2';
    
    const keyboard = {
      reply_markup: {
        inline_keyboard: [
          [{ text: "👑 Admin", callback_data: "set_type_admin" }],
          [{ text: "🛠 Suporte", callback_data: "set_type_suporte" }],
          [{ text: "👷 Técnico", callback_data: "set_type_campo" }],
          [{ text: "🔙 Cancelar", callback_data: "admin_panel" }]
        ]
      }
    };
    
    return bot.sendMessage(chatId, "📌 Escolha o tipo de usuário:", keyboard);
  }

  if (estado.action === 'add_usuario_step3') {
    estado.nome = msg.text;
    
    // Verificar se já existe username na mensagem (opcional)
    let username = null;
    if (msg.from && msg.from.username) {
      username = msg.from.username;
    }
    
    db.run(
      `INSERT OR IGNORE INTO usuarios (telegram_id, nome, username, tipo) VALUES (?, ?, ?, ?)`,
      [estado.telegram_id, estado.nome, username, estado.tipo],
      (err) => {
        if (err) {
          bot.sendMessage(chatId, "❌ Erro ao adicionar usuário. ID pode já existir.");
        } else {
          bot.sendMessage(chatId, `✅ Usuário ${estado.nome} adicionado como ${estado.tipo}!`);
        }
        delete estados[chatId];
        mostrarPainelAdmin(chatId, msg.from.id);
      }
    );
    return;
  }

  // ========== FLUXO DE LOCALIZAÇÃO ==========
  if (msg.location) {
    console.log("📍 Localização recebida de:", msg.from.first_name);
    
    if (!estado.status) return;
    
    db.serialize(() => {
      db.run("BEGIN TRANSACTION");
      
      db.run(
        `DELETE FROM status_atual WHERE tecnico_nome = ?`,
        [msg.from.first_name],
        (err) => {
          if (err) {
            db.run("ROLLBACK");
            return bot.sendMessage(chatId, "❌ Erro ao atualizar.");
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
            (err) => {
              if (err) {
                db.run("ROLLBACK");
                return bot.sendMessage(chatId, "❌ Erro ao salvar.");
              }

              db.run("COMMIT");
              
              bot.sendMessage(chatId, "✅ Status atualizado com sucesso!", {
                reply_markup: { remove_keyboard: true }
              });
              
              delete estados[chatId];
              
              setTimeout(() => {
                mostrarMenuPrincipal(chatId, msg.from);
              }, 1000);
            }
          );
        }
      );
    });
    return;
  }

  // ========== FLUXO DE STATUS ==========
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

// ==================== EXPRESS ====================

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

app.get('/status', (req, res) => {
  res.json({ 
    status: 'online',
    timestamp: new Date()
  });
});

app.listen(3000, () => {
  console.log("🌐 Servidor rodando na porta 3000");
});