/* MAVV signal map — dotted world map with pulsing trade routes from India (vanilla port of a "signal map" background) */
(function(){
var LAND=['00000108effff80050000000000000','000007dfc07ffc000001007fc07800','00001c9ea07ff000000411fffe0000','03f807e9fc1ff00018013fffffff80','c3ffffffae3f80007fcff7ffffffff','27fffffebc1e0e00effffffffffffe','07fffff8b40c0003dffffffffffffc','0183fff83a000003c7fffffffffa40','0000fffc1f0000209fffffffffc0c0','00007fffbf800071ffffffffff8180','00003fffbf800017ffffffffffe000','00003ffffb40001fffffffffffc000','00001ffffe00001ffd7fffffffc000','00001ffffa00000f787fffffff9000','00001ffff00000783f3ffffffe0000','00001fffe000207017ffffffe42000','00000fffe000000e00fffffff26000','000007ffc000007f00fffffff00000','000001ff8000007fdffffffff80000','000003f0000002fffef7fffff00000','000000f0000001fffefbffffe00000','00000070c00001ffff7f1fffc00000','00800072200001ffff7e0f9e000000','0000003e000001ffffbc0e1e000000','00000007000003ffffb80c0f000000','00000001000001ffffc00403000000','00000000970001fffff806000c0000','000000003f8000fffff00200040000','000000003fe00041fff00004200000','000000003fe00001ffe00004600000','000000007ff80001ffc00004e90000','000000007ffe0000ff80000210e000','000000007fff0000ff80000100bc00','000000003fff0000ff800000242800','000000003fff00007f800000000000','000000001ffe0000ff880000018000','000800000ffe0000ff90000007d000','0000000007fe0000ff1000000ff800','0000000007fc00007f3000003ff800','0000000007f000007f3000007ffc00','0000000007f000007e0000003ffe00','000000000fe000003c0000003ffe00','000000000fe000003c0000003cfc00','000000000f80000000000000207c00','000000000f80000000000000003800','000000000f00000000000000000000','000000001e00000000000000000808','000000000c00000000000000000010','000000001c00000000000000000000','000000000800000000000000000000','000000000800000000000000000000','000000000000000000000000000000'],W=120,H=52,LAT0=78,LAT1=-56;
function land(i,j){var r=LAND[j];if(!r)return 0;var n=parseInt(r[i>>2],16);return (n>>(3-(i&3)))&1}
function xy(lat,lon,w,h){return[(lon+180)/360*w,(LAT0-lat)/(LAT0-LAT1)*h]}
var HUB={india:[19.0,72.8]},DEST=[[25.2,55.3,'Dubai'],[1.3,103.8,'Singapore'],[31.2,121.5,'Shanghai'],[51.9,4.5,'Rotterdam'],[29.7,-95.3,'Houston'],[-33.9,151.2,'Sydney'],[-23.9,-46.3,'Santos'],[-29.9,31.0,'Durban'],[35.4,139.6,'Yokohama'],[24.9,67.0,'Karachi']];
function SignalMap(host,o){o=o||{};var c=document.createElement('canvas');c.className='sigmap';c.setAttribute('aria-hidden','true');host.appendChild(c);
 var g=c.getContext('2d'),dpr=Math.min(devicePixelRatio||1,1.5),w=0,h=0,dots=[],t0=performance.now(),run=true,vis=true,still=matchMedia('(prefers-reduced-motion: reduce)').matches;
 var col=o.color||'183,134,63',dot=o.dotColor||'255,255,255';
 function size(){var r=host.getBoundingClientRect();w=r.width;h=r.height;c.width=w*dpr;c.height=h*dpr;c.style.width=w+'px';c.style.height=h+'px';g.setTransform(dpr,0,0,dpr,0,0);
  // fit map width, keep aspect; on tall screens centre vertically
  var mw=Math.max(w,h*2.3),mh=mw/2.3,ox=(w-mw)/2+(o.shiftX||0)*mw,oy=(h-mh)/2;dots=[];var sx=mw/W,sy=mh/H;
  for(var j=0;j<H;j++)for(var i=0;i<W;i++)if(land(i,j))dots.push([ox+i*sx+sx/2,oy+j*sy+sy/2,Math.random()]);
  map={ox:ox,oy:oy,mw:mw,mh:mh,r:Math.max(.8,Math.min(sx,sy)*.18)}}
 var map;function P(lat,lon){var p=xy(lat,lon,map.mw,map.mh);return[map.ox+p[0],map.oy+p[1]]}
 function frame(n){if(!run)return;requestAnimationFrame(frame);if(!vis||document.hidden)return;var t=(n-t0)/1000;g.clearRect(0,0,w,h);
  for(var k=0;k<dots.length;k++){var d=dots[k],a=.10+.10*Math.sin(t*1.2+d[2]*6.28);g.fillStyle='rgba('+dot+','+a.toFixed(3)+')';g.beginPath();g.arc(d[0],d[1],map.r,0,6.283);g.fill()}
  var s=P(HUB.india[0],HUB.india[1]);
  for(var q=0;q<DEST.length;q++){var e=P(DEST[q][0],DEST[q][1]),mx=(s[0]+e[0])/2,my=(s[1]+e[1])/2-Math.hypot(e[0]-s[0],e[1]-s[1])*.28;
   g.strokeStyle='rgba('+col+',.22)';g.lineWidth=1;g.beginPath();g.moveTo(s[0],s[1]);g.quadraticCurveTo(mx,my,e[0],e[1]);g.stroke();
   var p=((t*.18+q/DEST.length)%1),u=1-p,px=u*u*s[0]+2*u*p*mx+p*p*e[0],py=u*u*s[1]+2*u*p*my+p*p*e[1];
   g.fillStyle='rgba('+col+',.95)';g.beginPath();g.arc(px,py,2.2,0,6.283);g.fill();
   var pr=(t*.6+q*.37)%1;g.strokeStyle='rgba('+col+','+(0.55*(1-pr)).toFixed(3)+')';g.beginPath();g.arc(e[0],e[1],2+pr*12,0,6.283);g.stroke();
   g.fillStyle='rgba('+col+',.85)';g.beginPath();g.arc(e[0],e[1],1.8,0,6.283);g.fill()}
  var hp=(t*.5)%1;g.strokeStyle='rgba('+col+','+(0.7*(1-hp)).toFixed(3)+')';g.lineWidth=1.5;g.beginPath();g.arc(s[0],s[1],3+hp*22,0,6.283);g.stroke();
  g.fillStyle='rgb('+col+')';g.beginPath();g.arc(s[0],s[1],3.4,0,6.283);g.fill();
  if(still){run=false}}
 size();addEventListener('resize',size);
 if('IntersectionObserver' in window)new IntersectionObserver(function(en){vis=en[0].isIntersecting}).observe(host);
 requestAnimationFrame(frame)}
window.SignalMap=SignalMap;
document.querySelectorAll('[data-signal-map]').forEach(function(el){SignalMap(el,{shiftX:innerWidth<760?-.18:.08})});
})();
