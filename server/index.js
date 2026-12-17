import { createServer } from 'node:http';
import { TranslationError, translateTexts } from './translator.js';

const port = Number(process.env.TRANSLATOR_PORT || 4318);
const maxBodyBytes = 64 * 1024;

function allowedOrigin(origin) {
  return !origin || /^chrome-extension:\/\/[a-p]{32}$/.test(origin) || /^http:\/\/(?:localhost|127\.0\.0\.1):5173$/.test(origin);
}

function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > maxBodyBytes) throw new TranslationError('請求內容過大', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new TranslationError('無法解析請求內容', 400); }
}

export function createTranslationServer(translate = translateTexts) {
  return createServer(async (request, response) => {
    const origin = request.headers.origin;
    if (!allowedOrigin(origin)) return sendJson(response, 403, { error: '不允許的來源' });
    if (origin) {
      response.setHeader('Access-Control-Allow-Origin', origin);
      response.setHeader('Vary', 'Origin');
    }
    if (request.url !== '/api/translate') return sendJson(response, 404, { error: '找不到 API' });
    if (request.method === 'OPTIONS') {
      response.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' });
      return response.end();
    }
    if (request.method !== 'POST') return sendJson(response, 405, { error: '請使用 POST' });
    if (!request.headers['content-type']?.startsWith('application/json')) return sendJson(response, 415, { error: '請使用 JSON' });
    try {
      const data = await readJson(request);
      const translations = await translate(data?.texts);
      sendJson(response, 200, { translations });
    } catch (error) {
      const known = error instanceof TranslationError;
      sendJson(response, known ? error.status : 500, { error: known ? error.message : '翻譯服務設定錯誤' });
    }
  });
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  createTranslationServer().listen(port, '127.0.0.1', () => {
    console.log('Azure 翻譯服務已啟動：http://127.0.0.1:' + port);
  });
}
