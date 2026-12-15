try{var __t=localStorage.getItem("entregas_tema");if(__t==="claro"||__t==="escuro")document.documentElement.setAttribute("data-tema",__t)}catch(e){}

try{var __p=localStorage.getItem("entregas_perfil");if(__p==="g"||__p==="m"||__p==="x")document.documentElement.setAttribute("data-perfil",__p)}catch(e){}

// layout por equipamento: gestor em tela larga (>= 1100 px, computador/tablet grande) recebe o painel desktop; demais, o layout de celular
try{(function(){var mq=window.matchMedia&&window.matchMedia("(min-width:1100px)");function ap(){var d=document.documentElement;var v=(mq&&mq.matches&&d.getAttribute("data-perfil")==="g")?"desk":"mob";if(d.getAttribute("data-layout")!==v)d.setAttribute("data-layout",v)}
window.__layout=ap;ap();if(mq){if(mq.addEventListener)mq.addEventListener("change",ap);else if(mq.addListener)mq.addListener(ap)}})()}catch(e){}

try{if(localStorage.getItem("entregas_menu")==="min")document.documentElement.setAttribute("data-side","min")}catch(e){}
