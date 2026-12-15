// Plantilla común de las páginas «Plan del finde» (índice y ciudad). Sin datos de suscriptores:
// solo eventos y locales públicos, y el formulario de alta a la newsletter.
import { escHtml as esc } from "../_seguridad.js";

export const SITEKEY = "0x4AAAAAACnvLtZ2C0VqNYjG";   // clave pública de Turnstile (la misma de app/components/useTurnstile.ts)

export function cabecera({ titulo, descripcion, canonical, indexable }) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0"/>
  <title>${esc(titulo)}</title>
  <meta name="description" content="${esc(descripcion)}"/>
  <link rel="canonical" href="${esc(canonical)}"/>
  ${indexable ? "" : `<meta name="robots" content="noindex,follow"/>`}
  <meta property="og:title" content="${esc(titulo)}"/>
  <meta property="og:description" content="${esc(descripcion)}"/>
  <meta property="og:type" content="website"/>
  <meta property="og:site_name" content="tresycuarto"/>
  <link rel="manifest" href="/manifest.json"/>
  <meta name="theme-color" content="#FB923C"/>
  <link rel="icon" href="/icon.svg" type="image/svg+xml"/>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;900&display=swap" rel="stylesheet"/>
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:'Inter',-apple-system,sans-serif;background:#FFF8EF;color:#1C1917;min-height:100vh}
    a{color:inherit}
    nav{background:#fff;border-bottom:1px solid #F5E6D3;padding:0 1.5rem;height:56px;display:flex;align-items:center;justify-content:space-between}
    .brand{font-weight:900;font-size:1.1rem;color:#FB923C;text-decoration:none;letter-spacing:-0.03em}
    .nav-r{font-size:.85rem;color:#78716C;text-decoration:none}
    main{max-width:720px;margin:0 auto;padding:2rem 1.5rem 4rem}
    .crumb{font-size:.8rem;color:#A8A29E;margin-bottom:1.25rem}
    .crumb a{color:#A8A29E;text-decoration:none}
    .tag{display:inline-block;font-size:.72rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#FB923C;background:#FEF0DC;padding:.25rem .75rem;border-radius:999px;margin-bottom:.9rem}
    h1{font-size:clamp(1.7rem,5vw,2.4rem);font-weight:900;letter-spacing:-.03em;line-height:1.15;margin-bottom:.6rem}
    .sub{color:#78716C;font-size:.95rem;line-height:1.6;margin-bottom:1.5rem}
    .card{background:#fff;border:1px solid #F5E6D3;border-radius:1.25rem;padding:1.15rem 1.25rem;margin-bottom:.9rem}
    .cuando{font-size:.78rem;font-weight:700;color:#FB923C;text-transform:capitalize}
    .card h2{font-size:1.05rem;font-weight:800;margin:.15rem 0 .35rem;letter-spacing:-.01em}
    .meta{font-size:.8rem;color:#78716C;margin-bottom:.4rem}
    .desc{font-size:.9rem;color:#44403C;line-height:1.55}
    .cerca{margin-top:.75rem;padding-top:.7rem;border-top:1px dashed #F5E6D3}
    .cerca p{font-size:.72rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#A8A29E;margin-bottom:.4rem}
    .cerca a{display:inline-block;font-size:.82rem;font-weight:600;color:#1C1917;background:#FFF8EF;border:1px solid #F5E6D3;border-radius:999px;padding:.25rem .7rem;margin:0 .3rem .35rem 0;text-decoration:none}
    .cerca a span{color:#A8A29E;font-weight:500}
    .badge{display:inline-block;font-size:.68rem;font-weight:700;border-radius:999px;padding:.15rem .55rem;margin-left:.4rem;background:#D1FAE5;color:#059669}
    .cta{background:#fff;border:1.5px solid #FB923C;border-radius:1.25rem;padding:1.4rem 1.25rem;margin:1.75rem 0;text-align:center}
    .cta h2{font-size:1.15rem;font-weight:800;margin-bottom:.35rem;letter-spacing:-.02em}
    .cta p.t{color:#78716C;font-size:.9rem;line-height:1.55;margin-bottom:1rem}
    .row{display:flex;gap:.5rem;flex-wrap:wrap;max-width:420px;margin:0 auto}
    .row input{flex:1;min-width:190px;padding:.8rem 1rem;border-radius:.875rem;border:1.5px solid #F5E6D3;font-size:1rem;outline:none;font-family:inherit}
    .row button{padding:.8rem 1.4rem;border-radius:.875rem;border:none;background:linear-gradient(135deg,#FB923C,#F59E0B);color:#fff;font-weight:800;font-size:1rem;cursor:pointer;font-family:inherit}
    .row button[disabled]{opacity:.7}
    .nota{font-size:.75rem;color:#A8A29E;margin-top:.7rem}
    .msg{font-size:.9rem;margin-top:.7rem;font-weight:600}
    .ok{color:#166534}.ko{color:#DC2626}
    ul.ciudades{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:.6rem}
    ul.ciudades a{display:flex;justify-content:space-between;align-items:center;background:#fff;border:1px solid #F5E6D3;border-radius:1rem;padding:.85rem 1rem;text-decoration:none;font-weight:700}
    ul.ciudades span{font-size:.78rem;color:#78716C;font-weight:500}
    .vacio{background:#fff;border:1px dashed #F5E6D3;border-radius:1.25rem;padding:1.5rem;text-align:center;color:#78716C;line-height:1.6;margin-bottom:1rem}
    footer{max-width:720px;margin:0 auto;padding:0 1.5rem 3rem;font-size:.8rem;color:#A8A29E}
    footer a{color:#78716C}
  </style>
  <script src="/m.js" defer></script>
</head>
<body>
  <nav>
    <a class="brand" href="/">tres<span style="color:#F59E0B">y</span>cuarto</a>
    <a class="nav-r" href="/plan-del-finde">Plan del finde</a>
  </nav>
`;
}

export function pie() {
  return `<footer>Los planes salen de agendas públicas y se revisan cada día. ¿Falta algo? <a href="/contacto/">Escríbenos</a>.</footer>
</body></html>`;
}

// Formulario de alta («Recíbelo los jueves»): mismo endpoint y mismo Turnstile (invisible) que el
// resto de la web. Espera al captcha hasta 10 s y lo renueva tras cada intento (es de un solo uso).
export function formularioAlta(ciudad) {
  return `<section class="cta" id="recibelo">
    <h2>Recíbelo los jueves</h2>
    <p class="t">${ciudad ? `El plan del finde de ${esc(ciudad)} en tu correo` : "El plan del finde de tu ciudad en tu correo"}, con los locales cerca de cada plan. Gratis y sin spam.</p>
    <div id="cf"></div>
    <form id="alta" data-origen="plan_finde">
      <div class="row">
        <input type="email" name="email" required placeholder="tu@email.com" aria-label="Tu email" autocomplete="email"/>
        <button type="submit">Recíbelo →</button>
      </div>
      <p class="msg" id="msg" role="status"></p>
    </form>
    <p class="nota">Puedes darte de baja cuando quieras.</p>
  </section>
  <script>
  (function(){
    var CIUDAD=${JSON.stringify(ciudad || "")}, tok="", wid=null, cargado=false;
    function pintar(){
      if(!window.turnstile||wid!==null||!document.getElementById("cf"))return;
      wid=window.turnstile.render("#cf",{sitekey:${JSON.stringify(SITEKEY)},size:"invisible",
        callback:function(t){tok=t},"expired-callback":function(){tok=""},"error-callback":function(){tok=""}});
    }
    function cargar(){
      if(cargado)return; cargado=true;
      window.onTurnstilePlan=pintar;
      var s=document.createElement("script");
      s.src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstilePlan&render=explicit";
      s.async=true; document.head.appendChild(s);
    }
    var f=document.getElementById("alta"), msg=document.getElementById("msg");
    ["focusin","pointerdown","touchstart"].forEach(function(e){f.addEventListener(e,cargar,{once:true,passive:true})});
    setTimeout(cargar,2500);
    function esperaToken(){
      return new Promise(function(ok){var n=0,iv=setInterval(function(){n++;if(tok||n>100){clearInterval(iv);ok(tok)}},100)});
    }
    f.addEventListener("submit",async function(ev){
      ev.preventDefault(); cargar();
      var email=f.email.value.trim(); if(!email)return;
      var b=f.querySelector("button"); b.disabled=true; msg.className="msg"; msg.textContent="Un momento…";
      try{
        var t=await esperaToken();
        var r=await fetch("/api/subscribe",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({email:email,ciudad:CIUDAD||undefined,ciudades:CIUDAD?undefined:[],cf_token:t,origen_form:"plan_finde"})});
        if(r.ok){msg.className="msg ok";msg.textContent="¡Apuntado! Revisa tu correo.";f.querySelector(".row").style.display="none";}
        else{msg.className="msg ko";msg.textContent=r.status===429?"Demasiados intentos. Espera un rato.":"No hemos podido apuntarte. Inténtalo de nuevo.";}
      }catch(e){msg.className="msg ko";msg.textContent="No hemos podido conectar. Inténtalo de nuevo.";}
      tok=""; if(window.turnstile&&wid!==null){try{window.turnstile.reset(wid)}catch(e){}}
      b.disabled=false;
    });
  })();
  </script>`;
}
