/** 빌드된 편집기와 3D 모델을 이 PC의 브라우저에 제공한다. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const port=5210;
const root=fileURLToPath(new URL('../dist/',import.meta.url)).replace(/[\\/]$/,'');
const identity={app:'RoomBatchLast',apiVersion:5};
function respond(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

const server=http.createServer((req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1');
    if(req.method!=='GET'&&req.method!=='HEAD')return respond(res,405,{error:'지원하지 않는 요청입니다.'});
    if(url.pathname==='/api/version')return respond(res,200,identity);
    // 정적 파일 제공과 프로젝트 폴더 밖 접근 차단
    const pathname = decodeURIComponent(url.pathname);
    let file = path.resolve(root, '.' + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403);
      return res.end();
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory())
      file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) {
      res.writeHead(404);
      return res.end('Build first: npm run build');
    }
    const mime = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.svg': 'image/svg+xml',
      '.webp': 'image/webp',
      '.png': 'image/png',
      '.glb': 'model/gltf-binary',
    };
    res.writeHead(200, {
      'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  } catch {
    if (!res.headersSent) respond(res, 400, { error: '요청 형식이 올바르지 않습니다.' });
  }
});

server.listen(port, '127.0.0.1', () => console.log(`RoomBatchLast http://127.0.0.1:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => process.exit(0));
}
server.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
