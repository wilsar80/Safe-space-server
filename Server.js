const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  perMessageDeflate: false
});

let waitingQueue = [];

const blockedWords = ['hate', 'kill', 'suicide', 'harm'];
function isSafe(text) {
  const lower = text.toLowerCase();
  return !blockedWords.some(word => lower.includes(word));
}

io.on('connection', (socket) => {
  socket.on('join_room', ({ role, mode }) => {
    if (role === 'seeker') {
      waitingQueue.push({ socketId: socket.id, mode });
      socket.emit('status', 'Waiting for a non-judgmental listener...');
    } else if (role === 'listener') {
      const matchIndex = waitingQueue.findIndex(u => !mode || u.mode === mode);
      if (matchIndex !== -1) {
        const seeker = waitingQueue.splice(matchIndex, 1)[0];
        const roomId = `room_${seeker.socketId}_${socket.id}`;

        socket.join(roomId);
        io.sockets.sockets.get(seeker.socketId)?.join(roomId);

        io.to(roomId).emit('matched', {
          roomId,
          mode: seeker.mode,
          notice: seeker.mode === 'vent'
            ? 'Vent Mode: Just listen with empathy. No unsolicited advice.'
            : 'Advice Mode: Open to gentle, constructive feedback.'
        });
      } else {
        socket.emit('status', 'No one waiting right now. Check back shortly.');
      }
    }
  });

  socket.on('send_message', ({ roomId, text }) => {
    if (!text || text.length > 1000) return;
    if (!isSafe(text)) {
      socket.emit('safety_alert', 'Message blocked by safety filter. Need crisis help? Call/text 988.');
      return;
    }
    io.to(roomId).emit('receive_message', {
      senderId: socket.id,
      text,
      timestamp: Date.now()
    });
  });

  const cleanup = () => {
    waitingQueue = waitingQueue.filter(u => u.socketId !== socket.id);
    socket.rooms.forEach((room) => {
      if (room !== socket.id) {
        io.to(room).emit('chat_ended', 'Session ended. All messages wiped from memory.');
        io.in(room).socketsLeave(room);
      }
    });
  };

  socket.on('leave_chat', cleanup);
  socket.on('disconnect', cleanup);
});

server.listen(3000, () => console.log('Zero-storage relay server running on port 3000'));
