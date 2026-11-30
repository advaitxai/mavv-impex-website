/* MAVV MaskedHeading — vanilla port of <MaskedHeading mediaType="video" fillScale parallax reveal="scale" trigger="view" spotlight outline>
   Usage: <h1 data-masked-heading data-src="video#id or url" data-fill-scale="1.3" data-parallax="34" data-spotlight-radius="180" data-outline> */
(function(){
function MaskedHeading(h){var o=h.dataset,fill=+o.fillScale||1.3,par=+o.parallax||34,rad=+o.spotlightRadius||180,outline='outline' in o,spot='spotlight' in o;
 var vid=o.src&&o.src[0]==='#'?document.querySelector(o.src):null;if(!vid&&o.src){vid=document.createElement('video');vid.src=o.src;vid.muted=vid.loop=vid.autoplay=vid.playsInline=true;if(o.poster)vid.poster=o.poster;vid.play().catch(function(){})}
 var c=document.createElement('canvas');c.className='mh-canvas';c.setAttribute('aria-hidden','true');h.classList.add('mh');h.appendChild(c);
 var g=c.getContext('2d'),dpr=Math.min(devicePixelRatio||1,2),w=0,ht=0,lines=[],mx=-999,my=-999,sm=[-999,-999],py=0,still=matchMedia('(prefers-reduced-motion: reduce)').matches;
 var off=document.createElement('canvas'),og=off.getContext('2d');
 function layout(){var r=h.getBoundingClientRect();w=r.width;ht=r.height;c.width=off.width=Math.round(w*dpr);c.height=off.height=Math.round(ht*dpr);c.style.width=w+'px';c.style.height=ht+'px';
  // read the real line boxes so canvas text sits exactly where the HTML text is
  lines=[];var spans=h.querySelectorAll('.hl');var cs=getComputedStyle(h);var font=cs.fontWeight+' '+cs.fontSize+' '+cs.fontFamily;
  spans.forEach(function(s){var gold=s.classList.contains('metal'),cur=null,tw=document.createTreeWalker(s,NodeFilter.SHOW_TEXT),tn;
   while((tn=tw.nextNode())){var txt=tn.textContent,re=/\S+/g,m;while((m=re.exec(txt))){var rg=document.createRange();rg.setStart(tn,m.index);rg.setEnd(tn,m.index+m[0].length);var b=rg.getBoundingClientRect();if(!b.width)continue;
    var top=Math.round(b.top-r.top);if(!cur||Math.abs(cur.top-top)>4){cur={top:top,x:b.left-r.left,base:b.bottom-r.top,txt:m[0],gold:gold,words:[]};lines.push(cur)}else{cur.txt+=' '+m[0]}cur.words.push([m[0],b.left-r.left])}}});
  lines.font=font;lines.size=parseFloat(cs.fontSize);lines.ls=cs.letterSpacing==='normal'?'0px':cs.letterSpacing;}
 function draw(){requestAnimationFrame(draw);
  // other scripts (text-split animations) may rewrite the heading's HTML: re-attach our canvas and re-measure
  if(c.parentNode!==h){h.querySelectorAll('.mh-canvas').forEach(function(x){x.remove()});h.appendChild(c);layout()}
  if(!w)return;try{paint()}catch(e){h._err=String(e)}}
 function paint(){var W=c.width,H=c.height;sm[0]+=(mx-sm[0])*.15;sm[1]+=(my-sm[1])*.15;
  // 1) text mask on offscreen
  og.setTransform(dpr,0,0,dpr,0,0);og.clearRect(0,0,w,ht);og.font=lines.font;if('letterSpacing' in og)og.letterSpacing=lines.ls;og.textBaseline='alphabetic';og.fillStyle='#fff';
  var desc=lines.size*.22;lines.forEach(function(l){l.words.forEach(function(wd){og.fillText(wd[0],wd[1],l.base-desc)})});
  // 2) video fill
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);g.globalCompositeOperation='source-over';
  var ready=vid&&vid.readyState>=2&&vid.videoWidth;
  if(ready){var vw=vid.videoWidth,vh=vid.videoHeight,s=Math.max(W/vw,H/vh)*fill,dw=vw*s,dh=vh*s;g.drawImage(vid,(W-dw)/2,(H-dh)/2+py*dpr,dw,dh)}
  else{var gr=g.createLinearGradient(0,0,W,H);gr.addColorStop(0,'#fff');gr.addColorStop(1,'#e2b56a');g.fillStyle=gr;g.fillRect(0,0,W,H)}
  // brighten + gold tint on the second line
  g.globalCompositeOperation='screen';g.fillStyle='rgba(255,255,255,.28)';g.fillRect(0,0,W,H);
  lines.forEach(function(l){if(!l.gold)return;g.globalCompositeOperation='multiply';g.fillStyle='#e9b65f';g.fillRect(0,(l.top-4)*dpr,W,(l.base-l.top+12)*dpr)});
  // spotlight: everything outside the circle is dimmed a little
  if(spot){g.globalCompositeOperation='source-over';var rg=g.createRadialGradient(sm[0]*dpr,sm[1]*dpr,0,sm[0]*dpr,sm[1]*dpr,rad*dpr);rg.addColorStop(0,'rgba(0,0,0,0)');rg.addColorStop(1,'rgba(0,0,0,.28)');g.fillStyle=rg;g.fillRect(0,0,W,H);
   g.globalCompositeOperation='screen';var rg2=g.createRadialGradient(sm[0]*dpr,sm[1]*dpr,0,sm[0]*dpr,sm[1]*dpr,rad*dpr);rg2.addColorStop(0,'rgba(255,240,210,.35)');rg2.addColorStop(1,'rgba(255,240,210,0)');g.fillStyle=rg2;g.fillRect(0,0,W,H)}
  // 3) keep only the letters
  g.globalCompositeOperation='destination-in';g.drawImage(off,0,0);
  // 4) outline
  if(outline){g.globalCompositeOperation='source-over';g.setTransform(dpr,0,0,dpr,0,0);g.font=lines.font;if('letterSpacing' in g)g.letterSpacing=lines.ls;g.lineWidth=1.1;lines.forEach(function(l){g.strokeStyle=l.gold?'rgba(233,196,111,.85)':'rgba(255,255,255,.7)';l.words.forEach(function(wd){g.strokeText(wd[0],wd[1],l.base-desc)})})}
 }
 h.addEventListener('pointermove',function(e){var r=h.getBoundingClientRect();mx=e.clientX-r.left;my=e.clientY-r.top});
 h.parentElement.addEventListener('pointermove',function(e){var r=h.getBoundingClientRect();mx=e.clientX-r.left;my=e.clientY-r.top});
 h.parentElement.addEventListener('pointerleave',function(){mx=w*.3;my=ht*.5});
 addEventListener('scroll',function(){var r=h.getBoundingClientRect();py=Math.max(-1,Math.min(1,(r.top+r.height/2-innerHeight/2)/innerHeight))*par},{passive:true});
 var rz;addEventListener('resize',function(){clearTimeout(rz);rz=setTimeout(layout,120)});
 (document.fonts&&document.fonts.ready||Promise.resolve()).then(function(){layout();mx=w*.3;my=ht*.5;sm=[mx,my];if(!still)draw();else{draw()}});
 // reveal="scale" trigger="view"
 if('IntersectionObserver' in window){var io=new IntersectionObserver(function(en){en.forEach(function(x){if(x.isIntersecting){h.classList.add('mh-in');io.disconnect()}})},{threshold:.2});io.observe(h)}else h.classList.add('mh-in');
}
window.MaskedHeading=MaskedHeading;
try{if(document.createElement('canvas').getContext('2d'))document.querySelectorAll('[data-masked-heading]').forEach(MaskedHeading)}catch(e){}
})();
