// --- Módulos Principais ---
const express = require('express');
const http = require('http');
const { Server } = require("socket.io");
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const { XMLParser } = require('fast-xml-parser');
const mime = require('mime-types');

// --- Configuração ---
const PORT = 8181;
const vlcUrl = 'http://localhost:8080/requests/status.xml';
const vlcPassword = 'password'; // Sua senha do VLC
const pollInterval = 3000;

// --- Setup do Servidor Web ---
const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'src','index.html'));
});

// --- Estado da Aplicação ---
let musicaAnterior = '';
let ultimosDados = {
    title: 'VLC Now Playing',
    artist: 'Aguardando música...',
    artwork_url: 'img404.jpg'
};

// --- Lógica Principal ---
io.on('connection', (socket) => {
    // console.log('Novo navegador conectado!');
    socket.emit('song-update', ultimosDados);
});

async function verificarVLC() {
    try {
        const resposta = await axios.get(vlcUrl, { auth: { username: '', password: vlcPassword } });
        const parser = new XMLParser({ ignoreAttributes: false });
        const dados = parser.parse(resposta.data);
        const estado = dados.root.state;

        if (estado !== 'playing' || !dados.root.information) {
            if (musicaAnterior !== 'parado') {
                musicaAnterior = 'parado';
                ultimosDados = { title: 'VLC Parado', artist: 'Nenhuma música tocando', artwork_url: 'img404.jpg' };
                io.emit('song-update', ultimosDados);
            }
            return;
        }

        const infos = {};
        const meta = [].concat(dados.root.information.category).find(cat => cat && cat['@_name'] === 'meta');

        if (meta && meta.info) {
            [].concat(meta.info).forEach(item => { infos[item['@_name']] = item['#text']; });
            const musicaAtual = infos.title || infos.filename || 'Desconhecido';

            if (musicaAtual !== musicaAnterior) {
                console.log(`\nMúsica alterada para: ${infos.title || musicaAtual}`);
                musicaAnterior = musicaAtual;

                let artworkPath = 'img404.jpg'; 
                if (infos.artwork_url) {
                    if (infos.artwork_url.startsWith('file:///')) {
                        try {
                            const sourcePath = decodeURIComponent(new URL(infos.artwork_url).pathname.substring(1));
                            const fileBuffer = fs.readFileSync(sourcePath);
                            const base64Image = fileBuffer.toString('base64');
                            const mimeType = mime.lookup(sourcePath) || 'image/jpeg';
                            artworkPath = `data:${mimeType};base64,${base64Image}`;
                            // console.log(artworkPath)
                            console.log('Capa do álbum convertida para Data URL em memória.');
                        } catch (readError) {
                            console.error('Erro ao ler arquivo da capa para Data URL:', readError.message);
                            artworkPath = 'img404.jpg';
                        }
                    } else if (infos.artwork_url.startsWith('http')) {
                        artworkPath = infos.artwork_url;
                    }
                }
                
                ultimosDados = { title: infos.title.replace(".mp3", "") || infos.filename.replace(".mp3", ""), artist: infos.artist, artwork_url: artworkPath };
                io.emit('song-update', ultimosDados);
            }
        }
    } catch (error) {
        if (musicaAnterior !== 'erro') {
            musicaAnterior = 'erro';
            console.error('Erro ao conectar com o VLC. Verifique se a URL e a senha estão corretas.');
            console.error("\nMessage error: " + error.message + "\n" + error)
            ultimosDados = { title: 'VLC Parado', artist: 'Nenhuma música tocando', artwork_url: 'img404.jpg' };
            io.emit('song-update', ultimosDados);
        }
    }
}

server.listen(PORT, () => {
    console.log(`🚀 Servidor pronto! Acesse em http://localhost:${PORT}`);
    setInterval(verificarVLC, pollInterval);
});