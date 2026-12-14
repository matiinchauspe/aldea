// PROTOTYPE — throwaway. Answers one question: does a live tmux terminal embedded in a
// browser panel (Bun pty + xterm.js + websocket) feel like the friend's aldea?
// Run: bun PROTOTYPE-tmux-terminal.ts   then open http://localhost:4747
const SESSION = "aldea";
const PORT = Number(process.env.ALDEA_PORT ?? 4790); // 4747 is Tenaza's
const WORKSPACE = "/Users/minchauspe-dev/Documents/Development/agentic-workspace";

const sh = (args: string[]) => {
  const r = Bun.spawnSync(["tmux", ...args]);
  return { ok: r.exitCode === 0, out: r.stdout.toString().trim(), err: r.stderr.toString().trim() };
};

if (!sh(["has-session", "-t", SESSION]).ok) {
  sh(["new-session", "-d", "-s", SESSION, "-n", "shell", "-c", WORKSPACE]);
}

const listWindows = () =>
  sh(["list-windows", "-t", SESSION, "-F", "#{window_index}\t#{window_name}\t#{pane_current_command}"])
    .out.split("\n").filter(Boolean)
    .map((l) => { const [index, name, cmd] = l.split("\t"); return { index, name, cmd }; });

let viewers = 0;

Bun.serve({
  port: PORT,
  hostname: "127.0.0.1", // never the LAN: this page is a shell
  async fetch(req, server) {
    const url = new URL(req.url);
    // Browsers allow cross-origin websockets: without this, any site you visit could open
    // ws://localhost:4747/term and type into your shell.
    const origin = req.headers.get("origin");
    if (origin && origin !== `http://localhost:${PORT}` && origin !== `http://127.0.0.1:${PORT}`) {
      return new Response("forbidden origin", { status: 403 });
    }
    if (url.pathname === "/term") {
      const win = url.searchParams.get("win") ?? "0";
      return server.upgrade(req, { data: { win } }) ? undefined : new Response("no ws", { status: 400 });
    }
    if (url.pathname === "/windows") return Response.json(listWindows());
    if (url.pathname === "/new-claude" && req.method === "POST") {
      const r = sh(["new-window", "-t", SESSION, "-n", "aprendiz", "-c", WORKSPACE, "-P", "-F", "#{window_index}", "claude"]);
      return Response.json({ index: r.out, err: r.err });
    }
    return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
  },
  websocket: {
    open(ws) {
      const { win } = ws.data as { win: string };
      // A grouped session per viewer: shares the windows of `aldea`, keeps its own current
      // window, so the browser never yanks the window your real terminal is looking at.
      const viewer = `${SESSION}-web-${++viewers}`;
      const proc = Bun.spawn(
        ["tmux", "new-session", "-t", SESSION, "-s", viewer, ";", "set-option", "destroy-unattached", "on", ";", "select-window", "-t", `${viewer}:${win}`],
        {
          env: { ...process.env, TERM: "xterm-256color" },
          terminal: { cols: 120, rows: 30, data: (_t, d) => ws.send(d) },
        },
      );
      Object.assign(ws.data as object, { proc, viewer });
      proc.exited.then(() => ws.close());
    },
    message(ws, msg) {
      const { proc } = ws.data as { proc: ReturnType<typeof Bun.spawn> };
      const text = typeof msg === "string" ? msg : new TextDecoder().decode(msg);
      if (text.startsWith("\u0000resize:")) {
        const [cols, rows] = text.slice(8).split("x").map(Number);
        proc.terminal?.resize(cols, rows);
        return;
      }
      proc.terminal?.write(text);
    },
    close(ws) {
      const { proc } = ws.data as { proc?: ReturnType<typeof Bun.spawn> };
      proc?.kill();
    },
  },
});

console.log(`aldea tmux prototype on http://localhost:${PORT}  (tmux session "${SESSION}")`);

const PAGE = /* html */ `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>PROTOTYPE · aldea tmux terminal</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/css/xterm.css">
<script src="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@xterm/addon-fit@0.10.0/lib/addon-fit.js"></script>
<style>
  body{margin:0;font-family:Georgia,serif;background:#3b2a1a;color:#f3e6c8;display:flex;height:100vh}
  #map{flex:1;display:flex;flex-direction:column;padding:16px;gap:8px;background:#6b8f3a}
  #map h1{margin:0;font-size:20px} .win{background:#f3e6c8;color:#3b2a1a;border:0;padding:8px;border-radius:6px;cursor:pointer;text-align:left}
  .win.on{outline:3px solid #e0a526} #new{background:#e0a526;color:#3b2a1a;border:0;padding:8px;border-radius:6px;cursor:pointer}
  #panel{width:62%;display:flex;flex-direction:column;background:#1b1b1b;border-left:4px solid #8a5a2b}
  #head{padding:6px 10px;font-family:monospace;font-size:13px;background:#2a2a2a}
  #term{flex:1;min-height:0;overflow:hidden;padding:4px} #keys{display:flex;gap:6px;padding:6px;background:#2a2a2a;flex-wrap:wrap}
  #keys button{font-family:monospace;background:#444;color:#eee;border:1px solid #666;border-radius:4px;padding:4px 10px;cursor:pointer}
  #state{font-family:monospace;font-size:12px;padding:6px 10px;color:#aaa;white-space:pre}
</style></head><body>
<div id="map"><h1>⚑ PROTOTYPE · aldea (solo la terminal)</h1><div id="wins"></div>
<button id="new">+ Crear aprendiz (ventana con claude)</button></div>
<div id="panel"><div id="head">sin ventana</div><div id="term"></div>
<div id="keys"></div><div id="state"></div></div>
<script>
const KEYS=[["Esc","\\x1b"],["↑","\\x1b[A"],["↓","\\x1b[B"],["⏎","\\r"],["Tab","\\t"],["⇧Tab","\\x1b[Z"],["1","1"],["2","2"],["3","3"],["Ctrl-C","\\x03"]];
const term=new Terminal({fontSize:13,cursorBlink:true,theme:{background:"#1b1b1b"}});
const fit=new FitAddon.FitAddon();term.loadAddon(fit);term.open(document.getElementById("term"));
let ws=null,cur=null,bytesIn=0,bytesOut=0;
const st={};const show=()=>{document.getElementById("state").textContent=
 "ventana: "+(cur??"-")+"   ws: "+(ws?["conectando","abierto","cerrando","cerrado"][ws.readyState]:"-")+
 "   tamaño: "+term.cols+"x"+term.rows+"   bytes in/out: "+bytesIn+"/"+bytesOut+
 "\\ndesde otra terminal: tmux attach -t aldea \\\\; select-window -t "+(cur??0)};
const send=s=>{if(ws&&ws.readyState===1){ws.send(s);bytesOut+=s.length;show();}};
for(const [l,s] of KEYS){const b=document.createElement("button");b.textContent=l;
 b.onclick=()=>{send(s);term.focus();};document.getElementById("keys").append(b);}
term.onData(send);
const sendSize=()=>{fit.fit();send("\\u0000resize:"+term.cols+"x"+term.rows);};
new ResizeObserver(sendSize).observe(document.getElementById("term"));
function open(win){ if(ws)ws.close(); cur=win; term.reset(); bytesIn=bytesOut=0;
 ws=new WebSocket("ws://"+location.host+"/term?win="+win); ws.binaryType="arraybuffer";
 ws.onopen=()=>{sendSize();show();term.focus();};
 ws.onmessage=e=>{const d=new Uint8Array(e.data);bytesIn+=d.length;term.write(d);show();};
 ws.onclose=show; document.getElementById("head").textContent="aldea:"+win+" · tmux en vivo"; loadWins(); }
async function loadWins(){const ws_=await (await fetch("/windows")).json();const el=document.getElementById("wins");el.innerHTML="";
 for(const w of ws_){const b=document.createElement("button");b.className="win"+(w.index===cur?" on":"");
  b.textContent="🧑‍🔧 "+w.index+" · "+w.name+" · "+w.cmd;b.onclick=()=>open(w.index);el.append(b);} }
document.getElementById("new").onclick=async()=>{const r=await (await fetch("/new-claude",{method:"POST"})).json();await loadWins();open(r.index);};
loadWins();show();
</script></body></html>`;
