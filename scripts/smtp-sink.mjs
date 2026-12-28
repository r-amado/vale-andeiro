import net from "node:net";
import { appendFileSync, writeFileSync } from "node:fs";

const port = Number(process.env.SMTP_SINK_PORT ?? "2527");
const out = process.env.SMTP_SINK_FILE ?? "/tmp/vale-andeiro-smtp.jsonl";
writeFileSync(out, "");

function reply(socket, line) {
  socket.write(`${line}\r\n`);
}

const server = net.createServer((socket) => {
  let buffer = "";
  let stage = "cmd";
  let message = "";
  reply(socket, "220 localhost ESMTP sink");

  socket.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    while (buffer.includes("\r\n")) {
      const idx = buffer.indexOf("\r\n");
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);

      if (stage === "data") {
        if (line === ".") {
          appendFileSync(out, `${JSON.stringify({ at: new Date().toISOString(), raw: message })}\n`);
          message = "";
          stage = "cmd";
          reply(socket, "250 OK");
        } else {
          message += `${line}\n`;
        }
        continue;
      }

      if (stage === "auth-user") {
        stage = "auth-pass";
        reply(socket, "334 UGFzc3dvcmQ6");
        continue;
      }
      if (stage === "auth-pass") {
        stage = "cmd";
        reply(socket, "235 OK");
        continue;
      }

      const upper = line.toUpperCase();
      if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
        reply(socket, "250-localhost");
        reply(socket, "250-AUTH LOGIN PLAIN");
        reply(socket, "250 OK");
      } else if (upper === "AUTH LOGIN") {
        stage = "auth-user";
        reply(socket, "334 VXNlcm5hbWU6");
      } else if (upper.startsWith("AUTH PLAIN")) {
        reply(socket, "235 OK");
      } else if (upper.startsWith("MAIL FROM") || upper.startsWith("RCPT TO")) {
        reply(socket, "250 OK");
      } else if (upper === "DATA") {
        stage = "data";
        message = "";
        reply(socket, "354 End data with <CR><LF>.<CR><LF>");
      } else if (upper === "QUIT") {
        reply(socket, "221 bye");
        socket.end();
      } else {
        reply(socket, "250 OK");
      }
    }
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`smtp-sink listening on ${port}`);
});
