/* ============================================================
   CYBER ONYX — the second shell.

   This file adds chrome; it never touches the engine. Everything
   it shows is read back out of the engine's own state at paint
   time, and every control it draws delegates to a function the
   engine already exports. If a figure cannot be derived from
   what the app actually knows, the panel says so rather than
   showing a number.

   It hooks three paint points by wrapping them - paintDash,
   renderBinder and showSection - so the shell repaints exactly
   when the app does, with no polling and no timers.
   ============================================================ */
(function(){

var D=document, root=D.documentElement;
root.setAttribute('data-skin','onyx');

/* ---------- tiny helpers ---------- */
function el(tag,cls,html){var n=D.createElement(tag);if(cls)n.className=cls;
  if(html!=null)n.innerHTML=html;return n;}
function esc(s){return String(s==null?'':s)
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
/* Every read of engine state goes through here. A panel that cannot be
   computed shows its fallback instead of throwing and taking the shell
   - and the app under it - down with it. */
function ask(fn,fallback){try{var v=fn();return (v===undefined||v===null)?fallback:v;}
  catch(e){return fallback;}}
function money(n){return ask(function(){return peso(n);},'\u2014');}
function num(n){return (+n||0).toLocaleString();}

var ICON={
  grid:'<path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z"/>',
  book:'<path d="M3 2h9a1 1 0 011 1v10a1 1 0 01-1 1H3zM5 2v12" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  cart:'<path d="M2 3h2l2 7h7l1.5-5H5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="7" cy="13" r="1.2"/><circle cx="12.5" cy="13" r="1.2"/>',
  swap:'<path d="M3 5h9l-2.5-2.5M13 11H4l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  trend:'<path d="M2 11l4-4 3 3 5-6" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  gear:'<circle cx="8" cy="8" r="2.4" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.2 2.2"/>',
  tag:'<path d="M8 2l6 6-6 6-6-6z" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  check:'<path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  spark:'<path d="M8 1.5l1.7 4.3 4.3 1.7-4.3 1.7L8 13.5 6.3 9.2 2 7.5l4.3-1.7z"/>',
  down:'<path d="M8 2v9M4.5 8L8 11.5 11.5 8" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  bell:'<path d="M4 7a4 4 0 118 0c0 3 1 4 1 4H3s1-1 1-4z" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  drop:'<path d="M8 2s4 4.6 4 7a4 4 0 11-8 0c0-2.4 4-7 4-7z" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  layer:'<path d="M8 2l6 3-6 3-6-3z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 8l6 3 6-3" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  back:'<path d="M9.6 3.2L4.8 8l4.8 4.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'
};
function svg(d,cls){return '<svg viewBox="0 0 16 16" aria-hidden="true"'+(cls?' class="'+cls+'"':'')+
  ' fill="currentColor">'+d+'</svg>';}

/* ============================================================
   What the engine actually knows. Each of these is a read, never
   a guess; where the answer is not knowable the function returns
   null and the panel that wanted it says so.
   ============================================================ */

/* the headline figure, and how it moved. DB.history is a daily
   series the engine already keeps, capped at 90 entries. */
function hist(){return ask(function(){return (DB.history||[]).slice();},[]);}
function worth(){
  return ask(function(){
    var b=ask(function(){return activeBinder();},null);
    return b?binderValue(b.id):totalValue();
  },0);
}
/* Change over a window, measured against the oldest snapshot that is
   at least that old. With nothing that old on file it returns null -
   a seven-day figure invented from three days of history is a lie
   with a number on it. */
function changeOver(days){
  var h=hist();
  if(h.length<2)return null;
  var now=h[h.length-1], cut=Date.now()-days*864e5, pick=null;
  for(var i=0;i<h.length-1;i++){
    var t=Date.parse(h[i].d+'T00:00:00');
    if(!isNaN(t)&&t<=cut)pick=h[i];
  }
  if(!pick)return null;
  var d=now.v-pick.v;
  return {abs:d, pct:pick.v?d/pick.v*100:0, from:pick.d, days:days};
}
/* the longest window the history can actually answer for */
function bestWindow(){
  var w=[30,14,7,3,1];
  for(var i=0;i<w.length;i++){var c=changeOver(w[i]);if(c)return c;}
  return null;
}

function ownedCards(){return ask(function(){return Object.keys(DB.own);},[]);}
function allCopies(){
  return ask(function(){
    var out=[];
    Object.keys(DB.own).forEach(function(id){
      (DB.own[id].copies||[]).forEach(function(cp){out.push(cp);});
    });
    return out;
  },[]);
}
function counts(){
  var ids=ownedCards(), copies=0, sets={}, rar={};
  allCopies().forEach(function(cp){
    copies+=(+cp.qty||0);
    var code=cp.code||cp.set||'';
    var pre=String(code).split('-')[0];
    if(pre)sets[pre]=1;
    if(cp.rarity)rar[cp.rarity]=(rar[cp.rarity]||0)+(+cp.qty||0);
  });
  return {cards:ids.length, copies:copies, sets:Object.keys(sets).length, rar:rar};
}
/* ---- what counts as a foil ----
   Not a list kept here, which would be a third rarity ladder to forget
   to update. The engine already encodes it: every rarity carries the
   class that paints it, and the three that are not foiled are the three
   that get a flat one. RARITIES is the ladder for whichever region is
   open, so this answers correctly for both without knowing either.
   AE has 12 rarities and OCG-JP 19; a Normal Parallel Rare is foiled
   and a Normal Rare is not, which a list by name tends to get wrong. */
var FLAT=/^f-(common|rare|normalrare)$/;
function ladder(){return ask(function(){return RARITIES;},[])||[];}
function rarOf(k){
  var L=ladder();
  for(var i=0;i<L.length;i++)if(L[i].k===k)return L[i];
  return null;
}
function foilShare(){
  var c=counts(), tot=0, foil=0, known=0;
  Object.keys(c.rar).forEach(function(k){
    tot+=c.rar[k];
    var r=rarOf(k);
    if(!r)return;                       /* a rarity this region has no row for */
    known+=c.rar[k];
    if(!FLAT.test(r.f))foil+=c.rar[k];
  });
  return known?{pct:foil/known*100,foil:foil,tot:known}:null;
}
function condShare(){
  var tot=0, nm=0;
  allCopies().forEach(function(cp){
    var q=+cp.qty||0;
    if(!cp.cond)return;
    tot+=q; if(cp.cond==='NM')nm+=q;
  });
  return tot?{pct:nm/tot*100,nm:nm,tot:tot}:null;
}
/* How much of what you can see is in your hands. It is measured
   against the list the binder is showing, which is the same list
   the "x / y cards" readout on the toolbar counts. */
/* AGAINST EVERY CARD, NOT AGAINST WHAT IS ON SCREEN.

   This read visible(), which is the filtered list - so the same binder was
   100% complete with Show owned on and 0.1% complete with it off, and the
   figure moved when you picked a rarity. A number that changes meaning
   when you flick an unrelated switch is worse than no number: you cannot
   compare it with the one you saw yesterday.

   It counts distinct cards owned against every card the region has, which
   is the only reading that holds still. */
function completion(){
  return ask(function(){
    var all=allCards();
    if(!all||!all.length)return null;
    var have=0;
    for(var i=0;i<all.length;i++)if(copiesIn(all[i].id).length)have++;
    return {pct:have/all.length*100, have:have, of:all.length};
  },null);
}
function setsComplete(){
  return ask(function(){
    if(typeof SETS!=='object'&&typeof setRows!=='function')return null;
    return null;              /* no honest source yet - see note in the panel */
  },null);
}
function sellShelf(){
  return ask(function(){
    if(!pileOn('b-sell'))return null;
    var val=binderValue('b-sell'), n=0;
    allCopies().forEach(function(cp){if(cp.b==='b-sell')n+=(+cp.qty||0);});
    return {val:val,n:n};
  },null);
}
function wants(){return ask(function(){return wantTotals();},null);}
function openDeals(){
  return ask(function(){
    return (DB.deals||[]).filter(function(d){
      return d&&d.status!=='done'&&d.status!=='closed'&&d.status!=='cancelled';
    }).length;
  },0);
}
function topMovers(n){return ask(function(){return movers(n)||[];},[]);}

/* The change on its own does not say whether it matters: twenty pesos on
   a card worth thirty is a different event from twenty on a card worth
   four thousand. The showcase has room for both, so it carries both. */
function moverRows(n){
  return ask(function(){
    return (movers(n)||[]).map(function(m){
      var c=cardById(m.id), v=0, q=0;
      /* EVERY copy, not copiesIn. copiesIn narrows to the pile you are
         browsing, and movers() sums the change across all of them - so
         the panel was printing a change for eight copies beside a value
         for the two of them that happened to be in this binder, and
         nothing at all for a card kept entirely on the selling shelf. */
      var cps=ask(function(){return (ownOf(m.id)||{}).copies||[];},[]);
      var best=null, bestV=-1;
      cps.forEach(function(cp){
        var qty=+cp.qty||1, one=copyValue(cp,c)||0;
        q+=qty; v+=one*qty;
        if(one>bestV){bestV=one;best=cp;}
      });
      /* Which printing the figure is really about: the dearest one you
         hold, since that is the copy carrying the move. */
      var first=best||cps[0]||{};
      /* Every rarity you hold of this card, in ladder order, so three
         printings of one card read as three printings and not as one. */
      var seen={}, rars=[];
      cps.forEach(function(cp){
        if(cp.rarity&&!seen[cp.rarity]){seen[cp.rarity]=1;rars.push(cp.rarity);}
      });
      var was=v-m.d;
      /* A card's price is a per-copy thing; the pile is arithmetic on top
         of it. Showing the pile's move as the headline meant a card that
         went up nineteen pesos announced itself as +3,668 and the reader
         had to divide to find out what actually happened. */
      return {id:m.id,name:m.name,d:m.d,now:v,qty:q,
              perNow:q?v/q:0,
              perWas:q?was/q:0,
              perD:q?m.d/q:0,
              pct:was>0?(m.d/was)*100:0,
              code:first.set?String(first.set).split('-')[0]:'',
              rars:rars};
    });
  },[]);
}

/* ---- when nothing has moved, show what is newest ----
   An empty panel is a dead panel, and "no card has changed price" is a
   sentence nobody needs twice. The binder always holds a most-recent
   addition, so that is what the panel falls back to - same face, same
   rotation, and the pill says why the card is there rather than
   pretending it moved. */
/* "added 12 Dec", or "added today" - a date you can place without
   counting back from a number of days. */
function whenAdded(ts){
  var d=new Date(ts); if(isNaN(d))return '';
  var now=new Date();
  var day=Math.round((new Date(now.getFullYear(),now.getMonth(),now.getDate())
    -new Date(d.getFullYear(),d.getMonth(),d.getDate()))/86400000);
  if(day<=0)return 'today';
  if(day===1)return 'yesterday';
  try{return d.toLocaleDateString(undefined,{day:'numeric',month:'short'});}
  catch(e){return day+'d ago';}
}

function latestRows(n){
  return ask(function(){
    var out=[],id;
    for(id in DB.own){
      var o=DB.own[id];
      if(!o||!(o.copies||[]).length)continue;
      out.push({id:id,at:+o.added||0});
    }
    out.sort(function(a,b){return b.at-a.at;});
    return out.slice(0,n).map(function(e){
      var own=ownOf(e.id)||{}, card=cardById(e.id);
      var cps=own.copies||[], v=0,q=0,best=null,bestV=-1,seen={},rars=[];
      cps.forEach(function(cp){
        var qty=+cp.qty||1, one=copyValue(cp,card)||0;
        q+=qty; v+=one*qty;
        if(one>bestV){bestV=one;best=cp;}
        if(cp.rarity&&!seen[cp.rarity]){seen[cp.rarity]=1;rars.push(cp.rarity);}
      });
      var first=best||cps[0]||{};
      return {id:e.id,name:(card&&card.name)||own.n||'',
              d:0,now:v,qty:q,perNow:q?v/q:0,perWas:0,perD:0,pct:0,
              code:first.set?String(first.set).split('-')[0]:'',
              rars:rars,isNew:true,at:e.at};
    });
  },[]);
}

/* ---- the showcase ----
   It rebuilds only its own node, never the panel around it: a repaint of
   the whole top row every four seconds would re-fetch the card art and
   flicker the two cards either side of it, which is a high price for a
   crossfade. */
var pulseMv=[], pulseIx=0, pulseTimer=null, PULSE_MS=4200;
/* Six, not eight. The dots and the set/rarity chips share the last line,
   and eight dots took enough of it that the second chip was cut in half -
   the rarity is the thing a collector is actually checking, so it keeps
   the room and the rotation gives two up. */
var PULSE_N=6, pulseTag='';

function hoverable(){
  try{return matchMedia('(hover:hover)').matches;}catch(e){return true;}
}

function stillMotion(){
  try{return matchMedia('(prefers-reduced-motion:reduce)').matches;}
  catch(e){return false;}
}

function pulseFace(instant){
  var box=D.getElementById('oz-show');
  if(!box)return;
  if(!pulseMv.length){box.innerHTML='';return;}
  if(pulseIx>=pulseMv.length)pulseIx=0;
  var m=pulseMv[pulseIx], u=m.d>0;
  box.innerHTML=
    '<div class="oz-face '+(u?'up':'dn')+(instant||stillMotion()?'':' in')+'" '+
      'title="'+esc(m.name)+'">'+
      '<span class="ar"><img src="'+esc(CARD_IMG(m.id))+'" alt="" '+
        'loading="lazy" decoding="async"></span>'+
      '<span class="tx">'+
        /* the panel's own label, inline, so the card can have the full
           height of the panel beside it */
        '<span class="hd"><em>Market pulse</em>'+
          (pulseTag?'<i class="oz-tag">'+esc(pulseTag)+'</i>':'')+'</span>'+
        '<span class="nm">'+esc(m.name)+'</span>'+
        /* what it was, what it is - the move itself, in the unit a price
           is quoted in */
        /* A strike-through alone reads as a correction, not as a price.
           Saying "was" makes it a fact of its own, which is what you
           compare the new one against. */
        /* A card that has not moved has no "was". It was printing
           "was \u20b10 \u2192 \u20b12,690", which is not a price history, it is
           a missing number dressed as one. No earlier price, no arrow:
           just what the card is worth. */
        (m.perNow?'<span class="ba">'+
          (m.perWas&&m.perD
            ?'<span class="wa"><u>was</u><s>'+esc(money(m.perWas))+'</s></span>'+
             '<em>\u2192</em>'
            :'')+
          '<b>'+esc(money(m.perNow))+'</b>'+
        '</span>':'')+
        '<span class="oz-mv">'+
          (m.perD?'<b>'+(u?'\u25b2 +':'\u25bc \u2212')+esc(money(Math.abs(m.perD)))+' ea</b>':'')+
          (m.pct?'<i>'+(u?'+':'\u2212')+Math.abs(m.pct).toFixed(1)+'%</i>':'')+
        '</span>'+
        /* and then the pile: what the whole holding is worth, and what
           the move was worth across it */
        (m.now?'<span class="sb">'+esc(money(m.now))+' held'+
          (m.qty>1?' \u00b7 '+num(m.qty)+' copies':'')+
          (m.d?' \u00b7 '+(u?'+':'\u2212')+esc(money(Math.abs(m.d)))+' overall':'')+
          /* why this card and not another one */
          (m.isNew&&m.at?' \u00b7 added '+esc(whenAdded(m.at)):'')+
        '</span>':'')+
        /* chips and dots share the last line. Two half-empty rows at
           the foot of the panel were two rows the panel had to be tall
           enough for, and being tall enough is what kept pushing the
           name off the top. The counter goes with the dots, which is
           what it counts. */
        '<span class="ft">'+
          '<span class="tg">'+
            (m.code?'<em>'+esc(m.code)+'</em>':'')+
            m.rars.map(function(r){
              return '<em class="r">'+esc(r)+'</em>';}).join('')+
          '</span>'+
          '<span class="oz-dots" id="oz-dots"></span>'+
        '</span>'+
      '</span>'+
    '</div>';
  /* ---- an animation that never runs must not leave a hole ----
     `fill-mode:both` holds the FIRST frame for as long as the animation
     has not advanced, and an animation does not advance in a window the
     compositor has parked - an occluded pane, a tab just restored. The
     first frame here is opacity:0, so a parked animation is an empty
     panel, which is exactly the failure this project has already shipped
     once. Timers keep running when frames do not, so the class comes off
     on a clock: either the animation finished and this changes nothing,
     or it never started and the card appears anyway. */
  var face=box.querySelector('.oz-face');
  if(face&&face.classList.contains('in')){
    setTimeout(function(){
      if(face&&face.parentNode)face.classList.remove('in');
    },760);
  }
  var dots=D.getElementById('oz-dots');
  if(dots){
    dots.innerHTML=pulseMv.map(function(x,i){
      return '<button type="button" class="oz-dot2'+(i===pulseIx?' on':'')+'" '+
        'data-ix="'+i+'" aria-label="Card '+(i+1)+' of '+pulseMv.length+'"></button>';
    }).join('');
    [].forEach.call(dots.children,function(b){
      b.onclick=function(){pulseIx=+b.dataset.ix||0;pulseFace(false);pulseHold();};
    });
  }
  wireGo(box);
}


/* ---- set completion, four at a time ----
   Fifteen sets will not fit four rings across and would not be read if
   they did. So the panel works the way the showcase beside it does: a
   2x2 of rings, turning over to the next four on its own, with dots
   saying how many pages of sets there are and letting you go straight
   to one. Same clock as the cards, offset so the two panels are never
   mid-change at the same moment. */
var setsAll=[], setsPg=0, setsTimer=null, SETS_PER=4;

function setsPages(){return Math.max(1,Math.ceil(setsAll.length/SETS_PER));}

function setsFace(instant){
  var box=D.getElementById('oz-pies');
  if(!box)return;
  if(setsPg>=setsPages())setsPg=0;
  var page=setsAll.slice(setsPg*SETS_PER,setsPg*SETS_PER+SETS_PER);
  box.className='oz-pies'+(instant||stillMotion()?'':' in');
  box.setAttribute('data-n',String(page.length));
  box.innerHTML=page.map(function(st){
    var pct=st.total?Math.min(100,st.have/st.total*100):0;
    var done=st.have>=st.total&&st.total>0;
    var fill=done?'var(--oz-gr)':'var(--oz-cy)';
    /* The percentage is the glance; the count is the detail you go
       looking for, so it waits for a hover or a tap rather than
       crowding the same 64 pixels. */
    return '<button type="button" class="oz-pie'+(done?' done':'')+'" '+
      'data-set="'+esc(st.code)+'" '+
      'aria-label="'+esc(st.code)+': '+num(st.have)+' of '+num(st.total)+
        ', '+pct.toFixed(0)+' per cent">'+
      '<span class="pz">'+ring(pct,52,fill)+
        '<i class="v1">'+pct.toFixed(0)+'%</i>'+
        '<i class="v2">'+num(st.have)+'/'+num(st.total)+'</i>'+
      '</span>'+
      '<span class="pl">'+
        '<b>'+esc(st.code)+'</b>'+
        (st.d?'<u>'+esc(String(st.d).slice(0,7))+'</u>':'')+
      '</span>'+
    '</button>';
  }).join('');
  var dots=D.getElementById('oz-sdots');
  if(dots){
    var n=setsPages();
    dots.innerHTML=n<2?'':Array.apply(null,{length:n}).map(function(_,i){
      return '<button type="button" class="oz-dot2'+(i===setsPg?' on':'')+'" '+
        'data-ix="'+i+'" aria-label="Sets '+(i+1)+' of '+n+'"></button>';
    }).join('');
    [].forEach.call(dots.children,function(b){
      b.onclick=function(){setsPg=+b.dataset.ix||0;setsFace(false);setsHold();};
    });
  }
  wireGo(box);
}

function setsStep(){
  if(setsPages()<2)return;
  var host=D.getElementById('oz-pies');
  if(!host||!host.offsetParent)return;
  if(D.hidden)return;
  setsPg=(setsPg+1)%setsPages();
  setsFace(false);
}

function setsHold(){
  if(setsTimer){clearInterval(setsTimer);setsTimer=null;}
  setsStart();
}

function setsStart(){
  if(setsTimer||stillMotion())return;
  setsTimer=setInterval(setsStep,PULSE_MS);
}
function pulseStep(){
  if(!pulseMv.length||pulseMv.length<2)return;
  var host=D.getElementById('oz-show');
  if(!host||!host.offsetParent)return;      /* off screen: nothing to show */
  if(D.hidden)return;                        /* nor in a background tab */
  pulseIx=(pulseIx+1)%pulseMv.length;
  pulseFace(false);
  try{artFit();}catch(e){}
}

/* A tap on a dot means you are reading that one, so the clock restarts
   rather than moving you off it half a second later. */
function pulseHold(){
  if(pulseTimer){clearInterval(pulseTimer);pulseTimer=null;}
  pulseStart();
}

/* ---- the preview turns on its own ----
   With the pager gone there is nothing to press, and a binder that never
   moves is a photograph of a binder. It stops while the pointer is over
   it, because the one thing worse than a still preview is one that takes
   the card away while you are reading it. */
/* Four seconds a row. One row over every four seconds is a board that
   is quietly working; the whole sheet every four seconds was a slide
   show you could not read. */
/* ---- a showcase, not a metronome ----
   Four seconds exactly is a clock, and a clock in the corner of your eye
   is something you start counting with. Five to ten, drawn fresh each
   time, reads as a thing turning over at its own pace. */
var previewTimer=null, previewHover=false;
function previewWait(){return 5000+Math.round(Math.random()*5000);}

function previewStep(){
  if(stillMotion()||D.hidden||previewHover)return;
  /* the fit is mid-flight and about to move the sheet: a photograph
     taken now would be of a sheet that no longer exists */
  if(fitting)return;
  if(!ask(function(){return ROUTE==='menu';},false))return;
  var g=D.getElementById('page');
  if(!g||!g.offsetParent)return;
  /* mid-cycle: a row is still showing the old cards, so send it over
     rather than moving the page on top of it */
  if(sliceIx>0&&sliceIx<sliceN&&sliceHold){slicePeel(g);return;}
  if(sliceIx!==0)sliceDrop();
  var nx=D.getElementById('next');
  if(!nx)return;
  if(nx.disabled){
    var jp=D.getElementById('jump');
    if(jp&&jp.value!=='1'){jp.value='1';
      jp.dispatchEvent(new Event('change',{bubbles:true}));}
    return;
  }
  sliceArm=true;
  try{ nx.click(); }
  finally{ sliceArm=false; }
}

function previewWatch(){
  var b=D.querySelector('.binder');
  if(!b||b.dataset.ozHov)return;
  b.dataset.ozHov='1';
  b.addEventListener('mouseenter',function(){previewHover=true;});
  b.addEventListener('mouseleave',function(){previewHover=false;});
  b.addEventListener('focusin',function(){previewHover=true;});
}

/* ---- the preview says where it is, and lets you say otherwise ----
   A preview that moves on its own with no marks is a slideshow you
   cannot steer. Six dots sit on the sheet itself, bottom centre: the
   lit one is this page within its group of six, and pressing one goes
   there. Pressing also resets the clock, because the one thing worse
   than no control is control that is overridden a second later. */
var DOTS_N=6;
function previewDots(){
  if(!ask(function(){return ROUTE==='menu';},false)){
    var old=D.getElementById('cz-dots');if(old)old.remove();return;}
  var host=D.querySelector('.binder');
  var jp=D.getElementById('jump');
  if(!host||!jp)return;
  var pg=parseInt(jp.value,10);if(!pg||pg<1)pg=1;
  var max=parseInt(jp.getAttribute('max'),10)||0;
  var base=Math.floor((pg-1)/DOTS_N)*DOTS_N;
  var box=D.getElementById('cz-dots');
  if(!box){
    box=el('div','cz-dots');box.id='cz-dots';
    box.addEventListener('click',function(e){
      var b=e.target.closest&&e.target.closest('button');
      if(!b)return;
      e.preventDefault();e.stopPropagation();
      var to=b.getAttribute('data-pg');
      if(!to)return;
      sliceDrop();
      sliceArm=true;
      try{ jp.value=to;jp.dispatchEvent(new Event('change',{bubbles:true})); }
      finally{ sliceArm=false; }
      if(previewTimer){clearTimeout(previewTimer);previewTimer=null;}
      previewPlay();
      previewDots();
    });
    host.appendChild(box);
  }
  var want=[],i;
  for(i=0;i<DOTS_N;i++){var n=base+i+1;if(!max||n<=max)want.push(n);}
  if(box.childNodes.length!==want.length||box.dataset.base!==String(base)){
    box.dataset.base=String(base);
    box.innerHTML=want.map(function(n){
      return '<button type="button" data-pg="'+n+'" '+
        'aria-label="Preview page '+n+'"></button>';}).join('');
  }
  [].forEach.call(box.children,function(b){
    b.classList.toggle('on',+b.getAttribute('data-pg')===pg);});
}

/* ---- the arrow keys belong to the binder, not to the preview ----
   The engine turns the page on Left/Right (and on A/D, which sit under
   the hand already there). On the Overview the sheet is a preview with
   its own clock, so a key press there moved something the reader was
   not steering. Capture on the document runs before the engine's own
   listener, which is on the document too but in the bubble phase. */
function keyGuard(){
  if(D.documentElement.dataset.ozKeys)return;
  D.documentElement.dataset.ozKeys='1';
  D.addEventListener('keydown',function(e){
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    var k=(e.key||'').toLowerCase();
    if(k!=='arrowleft'&&k!=='arrowright'&&k!=='a'&&k!=='d')return;
    if(!ask(function(){return ROUTE==='menu';},false))return;
    var t=e.target;
    if(t&&/INPUT|TEXTAREA|SELECT/.test(t.tagName||''))return;
    if(t&&t.isContentEditable)return;
    e.stopPropagation();
  },true);
}

function previewPlay(){
  if(previewTimer||stillMotion())return;
  /* a fresh wait after every turn, so no two gaps are the same */
  (function tick(){
    previewTimer=setTimeout(function(){
      previewStep();
      if(previewTimer)tick();
    },previewWait());
  })();
}

function pulseStart(){
  if(pulseTimer||stillMotion())return;      /* still motion: dots only */
  pulseTimer=setInterval(pulseStep,PULSE_MS);
}

/* ============================================================
   WHAT THE RAIL PANELS ARE MADE OF

   The mockup draws a segmented donut, a radar with targets and a
   balance beam. Each of those says something specific, so each
   needs a real answer behind it or it is a picture of a number.
   Where there is no answer yet the panel says so in the same
   shapes, rather than borrowing a plausible one.
   ============================================================ */

/* The shelf, split the way a seller thinks about it. Rarity already
   encodes what a card is worth, and the ladder carries that in its foil
   class - so the bands are read off the ladder rather than listed here,
   which is what makes them right in both regions and through a rarity
   being added to either. */
var BAND_PREMIUM=/f-(ultimate|secret|exsecret|prismatic|qcsr|collector|millennium|gold|holo)/;
function bandOf(k){
  var f=(rarOf(k)||{}).f||'';
  if(BAND_PREMIUM.test(f))return 2;
  if(FLAT.test(f))return 0;
  return 1;
}
var BANDS=[
  {n:'Plain',   c:'var(--oz-ink3)'},
  {n:'Foil',    c:'var(--oz-cy)'},
  {n:'Premium', c:'var(--oz-vi)'}
];

function shelfBands(){
  return ask(function(){
    if(!pileOn('b-sell'))return null;
    var seg=[0,0,0], n=0, total=0;
    /* Priced exactly the way the binder's own total prices it - copyValue
       is what binderValue uses, so the donut's segments always add up to
       the figure printed beside them. A panel whose parts disagree with
       its own sum is worse than no panel. */
    Object.keys(DB.own||{}).forEach(function(id){
      var c=cardById(id);
      ((DB.own[id]||{}).copies||[]).forEach(function(cp){
        if(cp.b!=='b-sell')return;
        var q=+cp.qty||0; if(!q)return;
        n+=q;
        var v=copyValue(cp,c)*q;
        seg[bandOf(cp.rarity)]+=v; total+=v;
      });
    });
    return {seg:seg,n:n,total:total};
  },null);
}

/* The radar is a real instrument here: distance from the middle is how far
   a card still is from the price you said you would pay. A blip on the
   centre is at or under target and worth acting on; one at the rim is a
   long way off. Cards with no target and no quote cannot be placed, so
   they sit on the rim rather than being invented a position. */
function radarTargets(max){
  return ask(function(){
    var out=[];
    Object.keys(DB.want||{}).forEach(function(id){
      wantRows(id).forEach(function(r){
        var q=rowQuote(id,r);
        var t=r.target!=null?+r.target:null;
        var d=1, met=false;
        if(q&&t){
          met=rowMet(id,r);
          /* how far over target, capped at twice the target */
          d=met?0:Math.min(1,(q.peso-t)/Math.max(t,1));
        }else if(q&&!t){ d=0.62; }
        out.push({id:id,name:cardName(id)||id,met:met,d:d,
                  t:t,now:q?q.peso:null});
      });
    });
    out.sort(function(a,b){return a.d-b.d;});
    return out.slice(0,max||6);
  },[]);
}

/* THE NEWEST SETS, AND HOW FAR INTO EACH YOU ARE.

   Not setGroups(): that is built from what you own, and it answers to
   Show owned - so the set you have just started, which is the one you
   want to see, is the one it drops. This reads the index instead, which
   knows every set and how many cards each holds, and counts your side
   of it from DB.own. Same reasoning as the completion fix: the figure
   must not move when you flick a switch about something else. */
function recentSets(n){
  return ask(function(){
    aeIndex();
    if(!AE_SIZE||!AE_SIZE.size)return [];
    var dates=setDates();
    /* distinct cards held, per set code */
    var have={};
    Object.keys(DB.own||{}).forEach(function(id){
      ((DB.own[id]||{}).copies||[]).forEach(function(cp){
        var p=setPrefix(cp.set); if(!p)return;
        (have[p]=have[p]||{})[id]=1;
      });
    });
    var out=[];
    AE_SIZE.forEach(function(total,pre){
      var d=dates.get(pre)||'';
      /* Undated cannot be ranked. And a "set" of a handful of cards is a
         promo or a tin - 0 of 1 at 0% reads as the panel being broken,
         not as a set you have not started. */
      if(!d||!total||total<12)return;
      out.push({code:pre,total:total,d:d,
                have:have[pre]?Object.keys(have[pre]).length:0});
    });
    out.sort(function(a,b){return b.d.localeCompare(a.d);});
    return out.slice(0,n||4);
  },[]);
}

/* ---- the two piles, kept between visits ----
   The trade panel holds its rows in a local of its own that dies with the
   panel, so the rail could only ever report a trade while you were
   standing in it - which is the one moment you do not need reporting.
   The totals it prints are watched instead and kept, so the rail can say
   what is on the scales after you have walked away from it. */
function readTrade(){
  var tot=D.getElementById('t-tot');
  if(!tot)return null;
  var b=tot.querySelectorAll('div > b');
  if(b.length<2)return null;
  var money=function(s){var m=String(s).replace(/[^0-9.]/g,'');return m?+m:0;};
  var g=D.getElementById('t-give'), t=D.getElementById('t-get');
  /* Rows, not children. An empty pile is not empty markup - the engine
     puts "Nothing yet." in it, which counted as one card, so a scale with
     nothing on it read "0 cards" nowhere and "1 card" twice. */
  var rows=function(n){return n?n.querySelectorAll('.trow').length:0;};
  var st={give:money(b[0].textContent), get:money(b[1].textContent),
          giveN:rows(g), getN:rows(t)};
  if(!st.giveN&&!st.getN&&!st.give&&!st.get)return null;
  return st;
}
function watchTrade(){
  /* Only while you are standing in the trade panel. Read on the way out,
     the node is half dismantled: the rows are still there and the totals
     have already gone, which is how the rail came to show two piles of
     one card each worth nothing at all. */
  if(!ask(function(){return ROUTE==='trade';},false))return;
  /* The totals strip has to be BUILT before its silence means anything.
     On the way in it is briefly an empty div, and at boot it does not
     exist at all - and an empty pair of piles clears the saved copy, so
     reading either of those as empty would wipe a trade on the way to
     showing it. */
  var tot=D.getElementById('t-tot');
  if(!tot||tot.querySelectorAll('div > b').length<2)return;
  var st=readTrade()||{give:0,get:0,giveN:0,getN:0};
  /* now an empty pair of piles clears the panel rather than pinning a
     pair of zeroes to every route */
  if(!st.giveN&&!st.getN){
    ask(function(){if(DB.ozTrade){delete DB.ozTrade;save();}},null);
    return;
  }
  var was=ask(function(){return DB.ozTrade;},null);
  if(was&&was.give===st.give&&was.get===st.get&&
     was.giveN===st.giveN&&was.getN===st.getN)return;
  ask(function(){DB.ozTrade=st;save();},null);
  if(!painting)setTimeout(repaint,0);
}
function tradeState(){
  return readTrade()||ask(function(){return DB.ozTrade||null;},null);
}
/* ============================================================
   Chrome
   ============================================================ */
var TABS=[
  ['menu',   'Overview',            ICON.grid],
  ['binder', 'Digital Binder',      ICON.book],
  ['selling','Selling',             ICON.tag],
  ['buying', 'Buying',              ICON.cart],
  ['deals',  'Deals',               ICON.spark],
  ['trade',  'Trade Hub',           ICON.swap],
  ['settings','Settings',           ICON.gear]
];

function buildBrand(){
  if(D.getElementById('oz-brand'))return;
  var bar=el('div','oz-brand');bar.id='oz-brand';

  var logo=el('div','oz-logo','<svg viewBox="0 0 24 24" fill="none" stroke="url(#ozg)" stroke-width="1.5">'+
    '<defs><linearGradient id="ozg" x1="0" y1="0" x2="24" y2="24">'+
    '<stop offset="0" stop-color="#22D3EE"/><stop offset="1" stop-color="#A855F7"/>'+
    '</linearGradient></defs>'+
    '<path d="M12 2l8.5 5v10L12 22 3.5 17V7z"/><path d="M12 7.5l4.5 2.6v5.2L12 18l-4.5-2.7v-5.2z"/></svg>');

  var id=el('div','oz-id',
    '<div class="oz-name"><b>DUELBINDER</b><i>//</i><em id="oz-mark">OCG \u00b7 AE Binder</em></div>'+
    '<div class="oz-sub"><span id="oz-ver">Collection tracker</span>'+
    '<span class="oz-dot" id="oz-live">Offline-ready</span></div>');

  var search=el('div','oz-search');
  var chips=el('div','oz-chips');chips.id='oz-chips';

  var end=el('div','oz-brand-end');end.id='oz-brand-end';

  bar.appendChild(logo);bar.appendChild(id);bar.appendChild(search);bar.appendChild(end);
  D.body.insertBefore(bar,D.body.firstChild);

  /* The controls are MOVED, not rebuilt: the search box, the region
     switch and the actions keep their ids, their listeners and the
     engine's references to them. */
  var hs=D.querySelector('header.top .hdr-search');
  if(hs){search.appendChild(hs);search.appendChild(chips);}
  var rs=D.getElementById('regsw'); if(rs)end.appendChild(rs);
  var acts=D.querySelector('header.top .acts'); if(acts)end.appendChild(acts);

  buildNav();
  paintChips();
}

function buildNav(){
  if(D.getElementById('oz-nav'))return;
  var nav=el('div','oz-nav');nav.id='oz-nav';
  var rate=el('div','oz-rate');rate.id='oz-rate';
  var wrap=el('div','oz-tabwrap');wrap.id='oz-tabwrap';
  var tabs=el('div','oz-tabs');tabs.id='oz-tabs';
  wrap.appendChild(tabs);
  var sync=el('div','oz-sync');sync.id='oz-sync';

  TABS.forEach(function(t){
    var b=el('button','oz-tab',svg(t[2])+'<span>'+esc(t[1])+'</span>');
    b.type='button';b.dataset.route=t[0];
    b.onclick=function(){
      /* No grow from a tab - a tab is twenty pixels and growing it
         would be a postage stamp inflating. Just the board swinging
         over, which is the part that says what this place is. */
      if(t[0]==='binder'&&ask(function(){return ROUTE!=='binder';},false))
        return bookGo(null);
      ask(function(){goRoute(t[0]);},null);};
    tabs.appendChild(b);
  });

  nav.appendChild(rate);nav.appendChild(wrap);nav.appendChild(sync);
  D.body.insertBefore(nav,D.getElementById('oz-brand').nextSibling);
  tabs.addEventListener('scroll',tabEdges,{passive:true});
}

/* The chips are filters, not labels: each one drives F.rar, which is
   the same field the rarity menu on the toolbar sets. */
/* The rarity chips used to sit under the search field. They are binder
   filters, and the binder has its own filter button two rows down; up
   here they were a second set of controls above a field that already
   searches by rarity name, on every route including the ones with no
   cards on them at all. The row goes, and the search field gets the
   width back. */
function paintChips(){
  var box=D.getElementById('oz-chips');
  if(box&&box.parentNode)box.parentNode.removeChild(box);
  return;
  /* eslint-disable no-unreachable */
  if(!box)return;
  var want=ask(function(){
    var sel=D.getElementById('t-rar');
    if(!sel)return [];
    return [].slice.call(sel.options).slice(1,5).map(function(o){
      return {v:o.value,t:o.textContent};
    });
  },[]);
  var cur=ask(function(){return F.rar;},'');
  box.innerHTML='';
  var reg=el('button','oz-chip');reg.type='button';
  reg.textContent=ask(function(){return regionLabel();},'Region');
  reg.setAttribute('aria-pressed','true');
  reg.onclick=function(){var b=D.querySelector('#regsw button:not([aria-pressed="true"])');if(b)b.click();};
  box.appendChild(reg);
  want.forEach(function(o){
    var c=el('button','oz-chip');c.type='button';c.textContent=o.t;
    c.setAttribute('aria-pressed',String(cur===o.v));
    c.onclick=function(){
      ask(function(){F.rar=(F.rar===o.v?'':o.v);renderBinder();},null);
      paintChips();
    };
    box.appendChild(c);
  });
}

/* ============================================================
   THE RARITY MENU, WHICH THE BROWSER WILL NOT LET YOU STYLE

   A <select> is two controls wearing one tag. The closed box is
   yours and takes a border, a radius and a colour; the open list
   is the operating system's and takes almost nothing. So the
   rarity menu was a cyan pill that opened into a Windows
   list box - white rows, a system-blue highlight, a hard square
   corner over a dark app - and "Quarter Century Secret Rare",
   which is twenty-seven characters, was clipped at the 132px the
   closed box is allowed.

   That is not a theming complaint. RARITY COLOUR IS MEANING IN
   THIS APP: the foil classes are how a card says what it is
   worth, they are on every pocket, every chip and every row, and
   the one place you go to CHOOSE a rarity was the one place that
   showed none of it. Nineteen names in a column of identical grey
   type, in the OCG ladder, where six of them differ by one word.

   So the list is built here instead: every row carries the same
   foil swatch the cards carry, its short key on the right in the
   mono face used for codes everywhere else, and no name is cut.
   The native control stays in the DOM, keeps its id, its value
   and its change handler - the engine clears it on Clear filters
   and refills it when the region flips, and all of that still
   works, because this is a face over it and not a replacement for
   it.
   ============================================================ */
var SEL_SPEC=[{id:'t-rar',key:'rar',swatch:true},
              {id:'t-sort',key:'sort',swatch:false}];
var selOpen=null;

function selClose(){
  if(!selOpen)return;
  var w=selOpen;selOpen=null;
  var pop=w.querySelector('.oz-sel-pop'), btn=w.querySelector('.oz-sel-btn');
  if(pop)pop.hidden=true;
  if(btn)btn.setAttribute('aria-expanded','false');
}

function selBuild(spec){
  var sel=D.getElementById(spec.id);
  if(!sel)return null;
  var w=D.getElementById('oz-'+spec.key);
  if(w&&w.parentNode===sel.parentNode)return w;
  if(w&&w.parentNode)w.parentNode.removeChild(w);

  w=el('div','oz-sel'+(spec.swatch?' oz-sel-rar':''));
  w.id='oz-'+spec.key;
  w.innerHTML='<button type="button" class="mini oz-sel-btn" '+
      'aria-haspopup="listbox" aria-expanded="false">'+
      (spec.swatch?'<i class="oz-sel-dot" aria-hidden="true"></i>':'')+
      '<span class="oz-sel-now"></span>'+
      '<svg class="oz-sel-chev" viewBox="0 0 16 16" aria-hidden="true" '+
      'fill="none" stroke="currentColor" stroke-width="1.7" '+
      'stroke-linecap="round" stroke-linejoin="round">'+
      '<path d="M4.6 6.4L8 9.8l3.4-3.4"/></svg></button>'+
    '<div class="oz-sel-pop" role="listbox" hidden></div>';
  sel.parentNode.insertBefore(w,sel.nextSibling);
  sel.classList.add('oz-sel-src');

  var btn=w.querySelector('.oz-sel-btn'), pop=w.querySelector('.oz-sel-pop');
  btn.setAttribute('aria-label',sel.getAttribute('aria-label')||'');
  btn.addEventListener('click',function(e){
    e.preventDefault();e.stopPropagation();
    var was=selOpen===w;
    selClose();
    if(was)return;
    selOpen=w;pop.hidden=false;btn.setAttribute('aria-expanded','true');
    var on=pop.querySelector('[aria-selected="true"]')||pop.firstElementChild;
    if(on){on.focus();
      /* a nineteen-rung ladder scrolls, and the rung you are on is
         the one you came to look at */
      if(on.offsetTop<pop.scrollTop||
         on.offsetTop+on.offsetHeight>pop.scrollTop+pop.clientHeight)
        pop.scrollTop=Math.max(0,on.offsetTop-pop.clientHeight/2+on.offsetHeight/2);}
  });
  pop.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('[role="option"]');
    if(!b)return;
    e.preventDefault();e.stopPropagation();
    selClose();btn.focus();
    if(sel.value===b.getAttribute('data-v'))return;
    sel.value=b.getAttribute('data-v');
    sel.dispatchEvent(new Event('change',{bubbles:true}));
  });
  pop.addEventListener('keydown',function(e){
    var k=e.key;
    if(k==='Escape'){e.preventDefault();selClose();btn.focus();return;}
    if(k!=='ArrowDown'&&k!=='ArrowUp'&&k!=='Home'&&k!=='End')return;
    e.preventDefault();
    var rows=[].slice.call(pop.querySelectorAll('[role="option"]'));
    var i=rows.indexOf(D.activeElement);
    var n=k==='Home'?0:k==='End'?rows.length-1
         :k==='ArrowDown'?Math.min(rows.length-1,i+1):Math.max(0,i-1);
    if(rows[n])rows[n].focus();
  });
  return w;
}

/* The ladder is nineteen rungs in one region and twelve in the
   other, and the engine refills the native list when the region
   flips - so the rows are compared against it on every repaint
   and rebuilt only when they actually differ. */
function selPaint(spec){
  var sel=D.getElementById(spec.id);
  var w=selBuild(spec);
  if(!sel||!w)return;
  var pop=w.querySelector('.oz-sel-pop');
  var opts=[].slice.call(sel.options);
  var sig=opts.map(function(o){return o.value+'\u0001'+o.textContent;}).join('\u0002');
  if(pop.dataset.sig!==sig){
    pop.dataset.sig=sig;
    pop.innerHTML=opts.map(function(o){
      var r=spec.swatch?rarByName(o.textContent):null;
      return '<button type="button" role="option" tabindex="-1" '+
        'data-v="'+esc(o.value)+'" aria-selected="false">'+
        (spec.swatch?'<i class="oz-sel-dot '+(r?esc(r.f):'any')+'"></i>':'')+
        '<span>'+esc(o.textContent)+'</span>'+
        (r?'<em>'+esc(r.k)+'</em>':'')+'</button>';
    }).join('');
  }
  /* mirrored, not mirrored once: Clear filters writes the native
     value straight and never tells anybody */
  var cur=sel.value;
  var on=null;
  [].forEach.call(pop.children,function(b){
    var hit=b.getAttribute('data-v')===cur;
    b.setAttribute('aria-selected',String(hit));
    if(hit)on=b;
  });
  if(!on)on=pop.firstElementChild;
  var now=w.querySelector('.oz-sel-now');
  var dot=w.querySelector('.oz-sel-dot');
  var txt=on?on.querySelector('span').textContent:'';
  if(now.textContent!==txt)now.textContent=txt;
  if(dot){
    var r=rarByName(txt);
    var cls='oz-sel-dot '+(r?r.f:'any');
    if(dot.className!==cls)dot.className=cls;
  }
  w.classList.toggle('on',!!cur);
  /* .gone is how the engine says "this filter does not apply to the
     board you are looking at", and it keeps the box in the layout so
     the row does not jump. The face has to say the same thing. */
  var gone=sel.classList.contains('gone');
  if(w.classList.contains('gone')!==gone){
    w.classList.toggle('gone',gone);
    if(gone&&selOpen===w)selClose();
  }
}

function rarByName(n){
  return ask(function(){
    for(var i=0;i<RARITIES.length;i++)
      if(RARITIES[i].n===n)return RARITIES[i];
    return null;
  },null);
}

function paintSelects(){
  SEL_SPEC.forEach(function(s){ try{selPaint(s);}catch(e){} });
  if(D.documentElement.dataset.ozSel)return;
  D.documentElement.dataset.ozSel='1';
  D.addEventListener('click',function(e){
    if(!selOpen)return;
    if(selOpen.contains(e.target))return;
    selClose();
  },true);
  D.addEventListener('keydown',function(e){
    if(selOpen&&e.key==='Escape')selClose();
  });
  window.addEventListener('resize',selClose,{passive:true});
}

/* ---- the row says whether it continues ----
   1 more to the right, 2 more both ways, 3 more to the left, nothing
   when the seven fit. Read off the scroller rather than guessed from
   the width, so it is right at any font size and in any language. */
function tabEdges(){
  var t=D.getElementById('oz-tabs'), w=D.getElementById('oz-tabwrap');
  if(!t||!w)return;
  var slack=t.scrollWidth-t.clientWidth;
  if(slack<4){w.removeAttribute('data-more');t.removeAttribute('data-scroll');return;}
  t.setAttribute('data-scroll','1');
  var l=t.scrollLeft>4, r=t.scrollLeft<slack-4;
  w.setAttribute('data-more',l&&r?'2':(r?'1':'3'));
}

/* the tab you are on must be the one you can see */
function tabIntoView(){
  var t=D.getElementById('oz-tabs');
  var on=t&&t.querySelector('.oz-tab[aria-current]');
  if(!t||!on||t.scrollWidth<=t.clientWidth+4)return;
  var tr=t.getBoundingClientRect(), br=on.getBoundingClientRect();
  if(br.left<tr.left+8||br.right>tr.right-8)
    t.scrollLeft+=(br.left-tr.left)-(tr.width-br.width)/2;
}

function paintNav(){
  var r=ask(function(){return ROUTE;},'menu');
  [].forEach.call(D.querySelectorAll('.oz-tab'),function(b){
    var on=b.dataset.route===r||(r==='wants'&&b.dataset.route==='buying');
    if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  /* syncStatus() is one line with both halves in it - "Prices 11d ago
     · ₱64.11 per $". The exchange rate is a standing fact and the
     ages are a freshness warning, so they are read apart and shown as
     two pills rather than one long sentence nobody finishes. */
  var line=ask(function(){return syncStatus();},'');
  var bits=String(line).split('\u00b7').map(function(s){return s.trim();})
                       .filter(Boolean);
  var rateBit='', ageBits=[];
  bits.forEach(function(b){
    if(/per \$|\u00a5|per \u00a5/.test(b))rateBit=b; else ageBits.push(b);
  });
  var rate=D.getElementById('oz-rate');
  if(rate){
    rate.hidden=!rateBit;
    rate.innerHTML=svg(ICON.drop)+'<b>'+esc(rateBit)+'</b>';
  }
  var sync=D.getElementById('oz-sync');
  if(sync)sync.innerHTML=svg(ICON.check)+'<span>'+
    esc(ageBits.join(' \u00b7 ')||'Not synced yet')+'</span>';
  var mk=D.getElementById('oz-mark');
  if(mk)mk.textContent=ask(function(){return regionLabel()+' Binder';},'Binder');
  /* The engine rewrites document.title when the region changes, which
     would leave two tabs both called "Asian-English Binder". This one
     says which build it is. */
  var want='DuelBinder \u2014 '+ask(function(){return regionLabel();},'Binder');
  if(D.title!==want)D.title=want;
  tabEdges();tabIntoView();
}

/* ============================================================
   Charts. Drawn as inline SVG from the same arrays the panels
   quote, so the picture and the figure can never disagree.
   ============================================================ */
function sparkPath(vals,w,h,pad){
  if(vals.length<2)return null;
  var mn=Math.min.apply(null,vals), mx=Math.max.apply(null,vals);
  var span=(mx-mn)||1, n=vals.length;
  var pts=vals.map(function(v,i){
    return [pad+i*(w-pad*2)/(n-1), h-pad-((v-mn)/span)*(h-pad*2)];
  });
  /* a light cardinal smoothing, so a daily series reads as a trend
     rather than as a saw */
  var d='M'+pts[0][0].toFixed(1)+','+pts[0][1].toFixed(1);
  for(var i=0;i<pts.length-1;i++){
    var p0=pts[i?i-1:0],p1=pts[i],p2=pts[i+1],p3=pts[i+2]||p2;
    var c1x=p1[0]+(p2[0]-p0[0])/6, c1y=p1[1]+(p2[1]-p0[1])/6;
    var c2x=p2[0]-(p3[0]-p1[0])/6, c2y=p2[1]-(p3[1]-p1[1])/6;
    d+='C'+c1x.toFixed(1)+','+c1y.toFixed(1)+' '+c2x.toFixed(1)+','+c2y.toFixed(1)+
       ' '+p2[0].toFixed(1)+','+p2[1].toFixed(1);
  }
  return {d:d,pts:pts,min:mn,max:mx};
}

function sparkSvg(vals,w,h,hue,fill){
  var s=sparkPath(vals,w,h,4);
  if(!s)return '';
  var id='ozs'+Math.random().toString(36).slice(2,8);
  var area=s.d+'L'+s.pts[s.pts.length-1][0].toFixed(1)+','+h+'L'+s.pts[0][0].toFixed(1)+','+h+'Z';
  return '<svg viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" aria-hidden="true">'+
    '<defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1">'+
      '<stop offset="0" stop-color="'+hue+'" stop-opacity="'+(fill?'.34':'.22')+'"/>'+
      '<stop offset="1" stop-color="'+hue+'" stop-opacity="0"/>'+
    '</linearGradient></defs>'+
    '<path d="'+area+'" fill="url(#'+id+')"/>'+
    '<path d="'+s.d+'" fill="none" stroke="'+hue+'" stroke-width="1.8" '+
      'stroke-linecap="round" stroke-linejoin="round"/>'+
    '<circle cx="'+s.pts[s.pts.length-1][0].toFixed(1)+'" cy="'+
      s.pts[s.pts.length-1][1].toFixed(1)+'" r="2.6" fill="'+hue+'"/>'+
  '</svg>';
}

function dial(pct,hue,icon){
  var p=Math.max(0,Math.min(100,pct||0));
  return '<div class="oz-dial" style="background:conic-gradient('+hue+' 0 '+
    p.toFixed(1)+'%, rgba(255,255,255,.07) '+p.toFixed(1)+'% 100%)">'+
    svg(icon)+'</div>';
}

/* ---- one set's progress ----
   A filled wedge was the wrong shape for this data. Every set here sits
   between one and twelve per cent, and a wedge that thin is a scratch on
   a disc - it reads as a rendering fault, not as a figure. An arc on a
   track reads as progress at any size, keeps its round end when there is
   almost nothing to draw, and leaves the middle free for the number. */
function ring(pct,size,color){
  var sw=7, r=(size-sw-2)/2, c=size/2, circ=2*Math.PI*r;
  var len=pct>0?Math.max(pct/100*circ,sw):0;   /* never less than its own cap */
  return '<svg class="oz-ring2" viewBox="0 0 '+size+' '+size+'" aria-hidden="true">'+
    '<circle cx="'+c+'" cy="'+c+'" r="'+r+'" fill="none" '+
      'stroke="var(--oz-pie-track)" stroke-width="'+sw+'"/>'+
    (len?'<circle cx="'+c+'" cy="'+c+'" r="'+r+'" fill="none" stroke="'+color+
      '" stroke-width="'+sw+'" stroke-linecap="round" stroke-dasharray="'+
      len.toFixed(2)+' '+(circ-len).toFixed(2)+'" transform="rotate(-90 '+c+' '+c+')"/>':'')+
    '</svg>';
}

function donut(parts,size){
  var tot=parts.reduce(function(s,p){return s+p.v;},0);
  if(!tot)return '';
  var r=size/2-7, c=size/2, circ=2*Math.PI*r, off=0;
  var out='<svg class="oz-donut" viewBox="0 0 '+size+' '+size+'" aria-hidden="true">';
  out+='<circle cx="'+c+'" cy="'+c+'" r="'+r+'" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="9"/>';
  parts.forEach(function(p){
    var len=p.v/tot*circ;
    out+='<circle cx="'+c+'" cy="'+c+'" r="'+r+'" fill="none" stroke="'+p.c+
      '" stroke-width="9" stroke-linecap="butt" stroke-dasharray="'+len.toFixed(2)+' '+
      (circ-len).toFixed(2)+'" stroke-dashoffset="'+(-off).toFixed(2)+
      '" transform="rotate(-90 '+c+' '+c+')"/>';
    off+=len;
  });
  return out+'</svg>';
}

/* ============================================================
   The three cards across the top
   ============================================================ */
function buildTop(){
  var host=D.getElementById('oz-top');
  if(host)return host;
  host=el('div','oz-top');host.id='oz-top';
  var dash=D.getElementById('dash');
  if(dash&&dash.parentNode)dash.parentNode.insertBefore(host,dash);
  else return null;
  return host;
}

function paintTop(){
  var host=buildTop();
  if(!host)return;
  /* Overview only. On Digital Binder these three cost 253 pixels off
     the top of the case - a whole row of cards - and they are the same
     three figures Overview opens with, one tap away. You go to the
     binder to be in the binder. */
  var onTop=ask(function(){return ROUTE==='menu';},false);
  host.hidden=!onTop;
  if(!onTop)return;

  var c=counts(), h=hist(), win=bestWindow();
  var vals=h.slice(-30).map(function(x){return x.v;});

  /* ---- net worth ---- */
  var dl;
  if(win){
    var cls=win.abs>0?'up':(win.abs<0?'dn':'flat');
    var ar=win.abs>0?'\u25b2':(win.abs<0?'\u25bc':'\u00b7');
    dl='<div class="oz-delta '+cls+'">'+ar+' '+esc(money(Math.abs(win.abs)))+
       ' ('+(win.abs>0?'+':'')+win.pct.toFixed(2)+'% \u00b7 '+win.days+'D)</div>';
  }else{
    dl='<div class="oz-delta flat">no earlier snapshot to compare with</div>';
  }
  /* The headline rarities are whatever the TOP of this region's ladder
     actually holds, not four keys named here - AE tops out at Overframe
     and OCG-JP at Holographic Rare, and neither list knows the other. */
  var rarBits=ladder().slice().sort(function(a,b){return (b.w||0)-(a.w||0);})
    .filter(function(r){return c.rar[r.k];})
    .slice(0,3)
    /* Codes, not names. "1 Quarter Century Secret Rare" is most of a
       line on its own and three of them wrapped this to three lines -
       and this panel is the tallest of the three, so every line it takes
       comes straight off the binder below. The code is what the rest of
       the app says anyway (the chips on the card beside this one read
       ScR and UtR), and the full name is on hover. */
    .map(function(r){return '<span title="'+esc(r.n)+'"><b>'+
      num(c.rar[r.k])+'</b> '+esc(r.k)+'</span>';});

  var worthCard=el('div','oz-card');worthCard.id='oz-worth';
  worthCard.innerHTML=
    '<h3>Portfolio net worth</h3>'+
    '<div class="oz-body">'+
      '<div class="oz-worth">'+esc(money(worth()))+'</div>'+dl+
      '<div class="oz-facts">'+
        '<span><b>'+num(c.cards)+'</b> '+(c.cards===1?'card':'cards')+'</span>'+
        '<span><b>'+num(c.copies)+'</b> '+(c.copies===1?'copy':'copies')+'</span>'+
        /* A copy filed under "any set" has no set code, so nought sets with
           cards in hand is right and reads as broken. It is left out. */
        (c.sets?'<span><b>'+num(c.sets)+'</b> '+(c.sets===1?'set':'sets')+'</span>':'')+
        rarBits.join('')+
      '</div>'+
      '<div class="oz-acts">'+
        '<button type="button" class="oz-btn" data-go="settings">'+svg(ICON.down)+'Export list</button>'+
        '<button type="button" class="oz-btn" data-go="deals">'+svg(ICON.spark)+'Deals</button>'+
        '<button type="button" class="oz-btn" data-go="buying">'+svg(ICON.bell)+'Wishlist</button>'+
      '</div>'+
      /* ---- the line goes UNDER the figures, not behind them ----
         As a backdrop it ran straight through "13 cards 27 copies 6
         sets" and you could read neither. It is a chart, so it gets a
         row of its own at the foot of the panel - the same move the
         card and the rings make in the two panels beside this one. */
      '<div class="oz-spark">'+sparkSvg(vals,420,78,'#34D399',true)+'</div>'+
    '</div>';

  /* ---- the pulse, one card at a time ----
     Four tiles side by side asked you to compare four cards at a glance,
     which at a third of a panel meant four names clipped to an ellipsis.
     One card at a time has the room to say which card it actually is -
     the art large enough to recognise, the name unclipped, what it is
     worth now and what it did. The rest are not hidden: the dots say how
     many there are and it moves through them on its own. */
  pulseMv=moverRows(PULSE_N);
  /* nothing has moved: fall back to what came in last */
  var pulseNew=false;
  if(!pulseMv.length){pulseMv=latestRows(PULSE_N);pulseNew=pulseMv.length>0;}
  if(pulseIx>=pulseMv.length)pulseIx=0;
  var pulse=el('div','oz-card');pulse.id='oz-pulse';
  var up=0,dn=0;
  pulseMv.forEach(function(m){if(m.d>0)up++;else if(m.d<0)dn++;});
  pulseTag=pulseNew
    ?(pulseMv.length>1?'latest '+num(pulseMv.length):'latest added')
    :(pulseMv.length
      ?(up?num(up)+' up':'')+(up&&dn?' \u00b7 ':'')+(dn?num(dn)+' down':'')
      :'nothing yet');
  /* The heading keeps its element for the narrow layout and for anything
     reading the page as a document; on a desktop it is hidden and the
     face draws its own, inline, so the picture gets the whole panel
     height instead of starting below a band of label. */
  pulse.innerHTML=
    '<h3>Market pulse<span class="oz-tag">'+pulseTag+'</span></h3>'+
    '<div class="oz-body">'+
      (pulseMv.length
        ? '<div class="oz-show" id="oz-show"></div>'
        /* only reachable with an empty binder */
        : '<p class="oz-empty">Mark a card as owned and it shows up here.</p>')+
    '</div>';

  /* ---- set completion ----
     A bar reads as a measurement and invites you to compare its length
     with the bar under it, which is the wrong comparison: these are four
     separate sets, not four parts of one thing. A pie reads as a
     proportion of its own whole, which is what each of these is. ---- */
  setsAll=recentSets(24);setsPg=0;
  var tele=el('div','oz-card');tele.id='oz-tele';
  tele.innerHTML='<h3>Set completion</h3><div class="oz-body">'+
    (setsAll.length
      ? '<div class="oz-pies" id="oz-pies"></div><div class="oz-dots" id="oz-sdots"></div>'
      : '<p class="oz-empty">Set sizes have not been fetched yet. Run a sync '+
        'and the newest sets show here with your progress through each.</p>')+
    '</div>';

  /* With one snapshot the pulse card has a sentence in it and nothing
     else, and the widest column in the row is the one with least to
     say. The three share the width evenly until there is a line to
     draw, and the row re-weights itself the day there is. */
  host.className='oz-top';
  host.innerHTML='';
  host.appendChild(worthCard);host.appendChild(pulse);host.appendChild(tele);
  wireGo(host);
  pulseFace(true);
  setsFace(true);
}

function rarName(k){var r=rarOf(k);return r?r.n:k;}

/* ============================================================
   Walking into a panel

   A panel you can open should open. The route was changing under
   the pointer with nothing to join the thing you pressed to the
   thing you got, which on a page with seven tabs reads as the app
   having jumped rather than as you having gone somewhere.

   So the panel lifts off the rail and grows to the screen. It
   carries no content on the way: by the time it is twice its own
   size nobody is reading the figure that was in it, and a scaled
   copy of that figure is the one thing that says "a picture of a
   panel" rather than "this panel is opening".
   ============================================================ */
/* ============================================================
   OPENING THE FILE

   The binder is a book, and a book is opened. It does not
   cross-fade into view and it does not slide up from the bottom:
   a closed cover is set down in front of you and the front board
   swings over on the spine.

   Three movements, and each of them is doing a job.

   The GROW carries the panel you pressed up to the middle of the
   screen as the closed file. It is the same move every other
   panel makes, so pressing the binder does not feel like a
   different app from pressing the trade calculator - it just
   does not stop there.

   The OPEN is the one that matters. The board turns on its left
   edge while the whole file slides right by half a board, which
   is what a book does on a table: the spine ends up in the
   middle rather than where the closed cover's left edge was.
   Skip the slide and the book opens off to one side.

   The FADE is the cheat. The board's back face and the page
   under it are plain paper, drawn from the same gradients the
   case is, so when the overlay goes there is nothing to see go.
   The real spread has been sitting underneath since the first
   sixty milliseconds, settled and ready, which is also why
   turning a page right after opening answers at once.

   A press, a key, or a second route anywhere lands it on the
   spot. The binder is used one-handed in a shop and a second of
   ceremony is a second of ceremony.
   ============================================================ */
var BOOK_SHUT=240, BOOK_SWING=500, BOOK_OUT=190;

function bookGo(from){
  var go=function(){ask(function(){goRoute('binder');},null);};
  if(stillMotion()){go();return;}

  var old=D.getElementById('oz-open');if(old)old.remove();

  var ov=el('div','oz-open');ov.id='oz-open';
  ov.setAttribute('aria-hidden','true');
  var fly=el('div','oz-open-fly');
  var book=el('div','oz-open-book');
  var page=el('div','oz-open-page','<i class="gut"></i>');
  var cover=el('div','oz-open-cover');
  var f=el('div','ocv-f',
    '<span class="hinge"></span>'+
    '<span class="plate">'+
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '+
        'stroke-width="1.3" aria-hidden="true">'+
        '<path d="M12 2l8.5 5v10L12 22 3.5 17V7z"/>'+
        '<path d="M12 7.5l4.5 2.6v5.2L12 18l-4.5-2.7v-5.2z"/></svg>'+
      '<b>DUELBINDER</b>'+
      '<em>'+esc(ask(function(){return regionLabel();},'Collection'))+'</em>'+
      '<u>COLLECTORS FILE</u>'+
    '</span>');
  var b=el('div','ocv-b','<i class="gut"></i>');
  cover.appendChild(f);cover.appendChild(b);
  book.appendChild(page);book.appendChild(cover);
  fly.appendChild(book);ov.appendChild(fly);
  D.body.appendChild(ov);

  /* The overlay is opaque from the first frame, so the route may change
     under it in this same task: the browser paints once at the end of a
     task and by then the old page is already covered. Nothing flashes,
     and the spread gets the whole of the animation to settle in. */
  go();

  /* Where the case actually landed, now that it has. Measured rather
     than guessed - the toolbar's height depends on how many controls
     fit on its row, which depends on the window. */
  var bn=D.querySelector('.binder');
  var tr=bn?bn.getBoundingClientRect():null;
  if(!tr||tr.width<80||tr.height<80){ov.remove();return;}

  /* Two pages or one. Below 760 the engine does not lay a spread, so
     there is no fold for the board to turn on and nothing to slide: the
     cover is the whole case and it swings off to the left, which is what
     opening a one-page book looks like. Sliding it half a board right
     would be a book widening to a width it never reaches. */
  var two=innerWidth>=760&&!!ask(function(){return DB.spread;},false)&&
          !!D.querySelector('#page.spread');
  if(!two)ov.classList.add('one');
  /* ---- the spine is the gutter, and it starts there ----
     The board used to be laid across the middle of the case and then
     slid half its own width right as it opened, so the spine would
     arrive over the rings. The slide never happened - translateX(50%)
     on the board computes to nothing here - so the cover hinged a
     quarter of the case in from the left and swung open across the
     left side, sitting off centre for the whole of it.

     Measured rather than slid now: the board IS the right half, so
     its left edge is the gutter before anything moves, and opening it
     lays it over the left half exactly. The rings are taken from the
     sheet rather than the case, because the case carries the toolbar
     and the pager and its middle is not the fold. */
  /* ---- measured off layout, not off a rect ----
     getBoundingClientRect carries every transform above the element,
     and the view this opens into is still running its own enter
     animation at the moment we measure. So the case was being read
     through a scale and a drop that were still moving, and the board
     came out short and a long way down the screen - opening at the
     bottom, which is exactly what it looked like.

     offsetLeft and offsetTop walk the layout instead, and no
     transform touches those. The sheet is what is measured rather
     than the case, because the sheet is what a cover covers - the
     case also carries the toolbar and the pager. */
  var box=function(n){
    var x=0,y=0,e=n;
    while(e){x+=e.offsetLeft;y+=e.offsetTop;e=e.offsetParent;}
    return {left:x-(window.pageXOffset||0),top:y-(window.pageYOffset||0),
            width:n.offsetWidth,height:n.offsetHeight};};
  var pg=D.getElementById('page');
  /* Half a spread wide, and laid CLOSED across the middle of the case.
     A closed book is one board in the centre of the desk, not one
     already sitting on the right-hand page. It slides half its own
     width right as it opens, so the spine arrives over the rings at
     the same moment the cover finishes coming off it. */
  var place=function(){
    var pr=pg?box(pg):{left:tr.left,top:tr.top,
                       width:tr.width,height:tr.height};
    if(!pr.width||!pr.height)return false;
    var gut=two?Math.round(pr.left+pr.width/2):Math.round(pr.left);
    var cw=Math.round(two?pr.width/2:pr.width), ch=Math.round(pr.height);
    var cx=Math.round(two?gut-cw/2:pr.left), cy=Math.round(pr.top);
    fly.style.cssText='left:'+cx+'px;top:'+cy+'px;width:'+cw+
      'px;height:'+ch+'px';
    return true;};

  /* ---- it starts shut, and it starts in the middle ----
     This used to fly in from the menu tile it was pressed on,
     translated and scaled from wherever that tile happened to sit.
     For the length of that flight the board was off to one side and
     part way down the screen, at a size that was not its own - which
     is the frame that read as the file opening off centre, because
     that is exactly what it was.

     There is no flight now. The board is put where it belongs, shut
     and centred, and held there long enough to be read as a closed
     book before anything moves. BOOK_SHUT is that pause. */
  var dead=false;
  var end=function(){
    if(dead)return;dead=true;
    D.removeEventListener('pointerdown',end,true);
    D.removeEventListener('keydown',end,true);
    if(ov.parentNode)ov.parentNode.removeChild(ov);
  };
  D.addEventListener('pointerdown',end,true);
  D.addEventListener('keydown',end,true);

  /* ---- placed once the sheet exists, not before ----
     goRoute has only just been told to show the binder, and the sheet
     is not laid out by the time this runs. Measured there it came back
     about half its real height and a couple of hundred pixels down the
     page - which is the board opening at the bottom.

     So it is measured again after a frame has gone by, and the board
     is not shown until that measurement is in. The overlay is opaque
     from its first frame, so there is nothing to see during the wait,
     and the wait is two frames against the 240ms it then sits there
     shut. A timer backs the frame callbacks up, because a frame does
     not always come. */
  fly.style.visibility='hidden';
  place();
  var begun=false;
  var begin=function(){
    if(begun||dead)return;begun=true;
    place();
    fly.style.visibility='';
    setTimeout(function(){if(!dead)ov.classList.add('swing');},BOOK_SHUT);
    setTimeout(function(){if(!dead)ov.classList.add('out');},
      BOOK_SHUT+BOOK_SWING);
    setTimeout(end,BOOK_SHUT+BOOK_SWING+BOOK_OUT+80);
  };
  if(window.requestAnimationFrame)
    window.requestAnimationFrame(function(){
      window.requestAnimationFrame(begin);});
  setTimeout(begin,110);
}

var HERO_GROW=380, HERO_SWAP=165, HERO_FADE=190;

function heroGo(cardEl,route){
  if(!route)return;
  var go=function(){ask(function(){goRoute(route);},null);};
  var r=cardEl&&cardEl.getBoundingClientRect?cardEl.getBoundingClientRect():null;
  /* The binder does not grow into a panel. It is a book. */
  if(route==='binder'){bookGo(r);return;}
  if(stillMotion()||!r||!r.width||!r.height){go();return;}

  /* one at a time: a second press mid-flight would leave the first
     panel hanging over the page it was opening */
  var old=D.getElementById('oz-hero');if(old)old.remove();

  /* The screen, below the nav. Growing only to the content column
     would leave the rail sitting there in full colour beside a panel
     claiming the focus, which is the thing the move is meant to say
     is over. The nav stays because it is how you come back. */
  var nav=D.getElementById('oz-nav');
  var vw=D.documentElement.clientWidth, vh=D.documentElement.clientHeight;
  /* Below 920 the nav is not sticky, so its bottom edge is wherever the
     page happens to be scrolled to - which at the top of a phone page is
     a long way down. Capped at a quarter of the screen: past that it is
     not a screen the panel is taking, it is a corner of one. */
  var top=nav?Math.max(0,Math.min(nav.getBoundingClientRect().bottom,vh*0.25)):0;
  var tw=vw, th=Math.max(80,vh-top);

  var h=el('div','oz-hero');h.id='oz-hero';
  h.setAttribute('aria-hidden','true');
  h.style.cssText='left:0;top:'+top+'px;width:'+tw+'px;height:'+th+'px';
  /* scaled DOWN onto the card rather than sized up from it: a transform
     is the one way to move a box this large without the browser laying
     it out again on every frame of the move */
  h.style.transform='translate('+r.left+'px,'+(r.top-top)+'px) scale('+
    (r.width/tw).toFixed(5)+','+(r.height/th).toFixed(5)+')';
  /* The transition is declared BEFORE the end value is written and the
     start value is committed in between, which is the whole trick: a
     browser handed both ends of a move inside one task draws only the
     end of it. The commit is a forced reflow rather than a frame
     callback - the pane parks its frame callbacks when the window is
     not in front, and a move that only happens while someone is
     watching the right window is not a move. */
  h.classList.add('go');
  D.body.appendChild(h);
  if(cardEl.style)cardEl.style.opacity='0';
  h.getBoundingClientRect();
  h.style.transform='none';

  /* The route is painted while the panel is large and opaque. Repainting
     a whole section is a long task; under a covering surface it costs
     nothing, where at the start it would eat the first frames of the
     move - which is exactly where the eye is. */
  setTimeout(go,HERO_SWAP);
  setTimeout(function(){h.classList.add('out');},HERO_GROW);
  setTimeout(function(){
    if(h.parentNode)h.parentNode.removeChild(h);
    /* the card is normally rebuilt by the repaint; if the route refused
       to change it is still the one we hid */
    if(cardEl.style&&cardEl.parentNode)cardEl.style.opacity='';
  },HERO_GROW+HERO_FADE+60);
}

function wireGo(scope){
  [].forEach.call(scope.querySelectorAll('[data-go-card]'),function(cd){
    if(cd.dataset.ozCard)return;cd.dataset.ozCard='1';
    cd.addEventListener('click',function(e){
      /* anything that already does something keeps doing it */
      var t=e.target;
      if(t&&t.closest&&t.closest('button,a,input,select,textarea,label,[data-card],[data-set],[data-go]'))return;
      heroGo(cd,cd.getAttribute('data-go-card'));
    });
  });
  [].forEach.call(scope.querySelectorAll('[data-go]'),function(b){
    if(b.dataset.ozOn)return;b.dataset.ozOn='1';
    b.onclick=function(){
      /* the arrow in the corner and the panel under it go the same
         way and look the same going: the move starts from the panel
         either way, not from the twenty pixels the arrow occupies */
      heroGo(b.closest?b.closest('.oz-card'):null,b.dataset.go);};
  });
  /* A card that has moved in price is a thing you want to look at, and a
     set you are part way through is a thing you want to open. Both are
     buttons, so both go somewhere. */
  [].forEach.call(scope.querySelectorAll('[data-card]'),function(b){
    if(b.dataset.ozOn)return;b.dataset.ozOn='1';
    b.onclick=function(){ask(function(){openDetail(b.dataset.card);},null);};
  });
  [].forEach.call(scope.querySelectorAll('[data-set]'),function(b){
    if(b.dataset.ozOn)return;b.dataset.ozOn='1';
    b.onclick=function(){
      /* ---- a tap is not a hover ----
         On a pointer the count appears under the cursor and the click
         still opens the set. On a touchscreen there is no hover at all,
         so the first tap is the look and the second is the trip: tapping
         straight through to the binder would mean the count could never
         be read on a phone. */
      if(b.classList.contains('oz-pie')&&!hoverable()&&
         !b.classList.contains('show')){
        [].forEach.call(b.parentNode.children,function(o){
          o.classList.remove('show');});
        b.classList.add('show');
        clearTimeout(b._ozT);
        b._ozT=setTimeout(function(){b.classList.remove('show');},2600);
        return;
      }
      ask(function(){
        goRoute('binder');F.set=b.dataset.set;VIEW='binder';
        page=0;renderBinder();
      },null);
    };
  });
}

/* ============================================================
   The right rail
   ============================================================ */
function buildRail(){
  var rail=D.getElementById('oz-rail');
  if(rail)return rail;
  var shell=D.querySelector('.shell');
  if(!shell)return null;
  rail=el('aside','oz-rail');rail.id='oz-rail';
  rail.setAttribute('aria-label','Collection panels');
  shell.appendChild(rail);
  return rail;
}

function card(title,bodyHtml,route){
  var c=el('div','oz-card');
  /* The plus was the only way in. It is 26 pixels in the corner of a
     panel that is three hundred wide, and every pixel of the rest looks
     exactly as clickable. The plus stays as the labelled control for
     the keyboard; the surface is a shortcut for the mouse. */
  if(route)c.setAttribute('data-go-card',route);
  c.innerHTML='<h3>'+esc(title)+
    (route?'<button type="button" class="oz-plus" data-go="'+esc(route)+
      '" aria-label="Open '+esc(title)+'">'+
      /* It was a plus. A plus on a panel means add one of these, and
         what it did was open the page. An arrow says where it goes. */
      svg('<path d="M3.5 8h8M8 4.5L11.5 8 8 11.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>')+'</button>':'')+
    '</h3><div class="oz-body">'+bodyHtml+'</div>';
  return c;
}

/* ============================================================
   THE RAIL NEVER OFFERS YOU THE ROOM YOU ARE IN

   Five panels, four slots. The panel for the route you are on
   is dropped and the spare takes its place, so every shortcut
   in the column goes somewhere you are not: on the trade
   calculator the trade panel is replaced by the binder, on
   Selling the selling panel is, and so on round.

   It is worth the code twice over. A panel that opens the page
   already open is a dead control in a column of live ones - and
   the one place every route wants a way back to, the binder,
   was the one place with no panel at all.
   ============================================================ */
var RAIL_ORDER=['selling','buying','deals','trade','binder'];
var RAIL_SLOTS=4;
var SWAP_MS=380;
var railWas=null, railNew={};

function railKeys(){
  var r=ask(function(){return ROUTE;},'menu');
  if(r==='wants')r='buying';
  var keys=RAIL_ORDER.filter(function(k){return k!==r;});
  /* Overview and Settings have no panel of their own, so nothing was
     dropped and five are left for four slots. The binder goes: it is
     the one place Overview already shows in full, further down the
     same screen. */
  if(keys.length>RAIL_SLOTS)keys=keys.filter(function(k){return k!=='binder';});
  return keys;
}

/* ---- the binder, as a panel ----
   The spare, and the one the other four hand over to. It shows the
   sheet you would land on rather than a figure about it, because the
   question it answers is "where was I" and a page number does not
   answer that. */
function binderPanel(){
  var st=ask(function(){
    var list=visible()||[];
    var per=Math.max(1,+PER||1);
    var pages=Math.max(1,Math.ceil(list.length/per));
    var at=Math.min(Math.max(0,+page||0),pages-1);
    return {n:list.length,per:per,pages:pages,at:at,
            sheet:list.slice(at*per,(at+1)*per),
            reg:regionLabel(),
            owned:!!F.ownedOnly,
            set:F.set||F.arch||''};
  },null);

  if(!st||!st.n)
    return card('Digital binder',
      '<p class="oz-empty">Nothing on the sheet for the filters set at the '+
      'moment. Clear them, or turn Show owned off, to browse the whole '+
      'pool.</p>','binder');

  var thumbs='';
  for(var k=0;k<8;k++){
    (function(c){
      var src=c?ask(function(){return CARD_IMG(c.id);},''):'';
      thumbs+=src
        ? '<i style="background-image:url(&quot;'+esc(src)+'&quot;)" title="'+
          esc(c.name||'')+'"></i>'
        : '<i class="e"></i>';
    })(st.sheet[k]);
  }
  /* No page count. The page SIZE is whatever layout the engine last
     applied, and that is the Overview preview's twelve on one route and
     the binder's sixteen on another - so "page 1 of 2" was true when it
     was printed and a lie by the time you had followed it to a sheet
     that said 1 of 1. What does not change under you is how many cards
     are in view and why, so that is what it says. */
  return card('Digital binder',
    '<div class="oz-mini" aria-hidden="true">'+thumbs+'<u></u></div>'+
    '<div class="oz-lines oz-mini-l">'+
      '<div class="oz-li oz-li-top"><span><b>'+num(st.n)+'</b> '+
        (st.n===1?'card':'cards')+' in view</span></div>'+
      '<div class="oz-li"><span>'+esc(st.reg||'Binder')+' \u00b7 '+
        (st.set?esc(st.set):(st.owned?'what you own':'the whole pool'))+
      '</span></div>'+
    '</div>','binder');
}

function sellingPanel(){
  var out=null, push=function(c){out=c;};
  /* ---- selling ----
     The donut is the shelf by rarity band, priced with copyValue so the
     three arcs add up to the figure printed beside them. ---- */
  var sb=shelfBands();
  if(sb){
    var segs=[];
    for(var bi=0;bi<3;bi++)if(sb.seg[bi]>0)segs.push({v:sb.seg[bi],c:BANDS[bi].c});
    var dn0=openDeals();
    var lines='';
    for(var bj=2;bj>=0;bj--){
      if(sb.seg[bj]<=0)continue;
      lines+='<div class="oz-li"><i style="background:'+BANDS[bj].c+'"></i>'+
        '<span>'+esc(BANDS[bj].n)+' \u00b7 '+esc(money(sb.seg[bj]))+'</span></div>';
    }
    push(card('Selling hub',
      '<div class="oz-split">'+
      (segs.length?donut(segs,74)
                  :'<div class="oz-ring-flat" aria-hidden="true"></div>')+
      '<div class="oz-lines"><div class="oz-sum">'+esc(money(sb.total))+'</div>'+
      '<div class="oz-li oz-li-top"><span>'+num(sb.n)+' '+
        (sb.n===1?'copy':'copies')+' on the shelf</span></div>'+
      lines+
      (dn0?'<div class="oz-li"><span>'+num(dn0)+' '+(dn0===1?'deal':'deals')+
           ' in progress</span></div>':'')+
      '</div></div>','selling'));
  }else{
    push(card('Selling hub',
      '<p class="oz-empty">The selling shelf is switched off in Settings. '+
      'Turn the pile back on and what is listed shows here.</p>','settings'));
  }
  return out;
}

function buyingPanel(){
  var out=null, push=function(c){out=c;};
  /* ---- wishlist ----
     A real instrument: the middle is your target price, the rim is a long
     way above it. A card sitting on the centre is one to go and buy. ---- */
  var w=wants();
  var tg=radarTargets(6);
  if(w&&w.cards){
    var blips='';
    for(var i=0;i<tg.length;i++){
      /* spread them around the dial so two cards at the same distance do
         not stack into one dot */
      var ang=(i*137.5)*Math.PI/180;
      var rr=6+tg[i].d*30;
      blips+='<i class="oz-blip'+(tg[i].met?' met':'')+'" style="left:'+
        (37+Math.cos(ang)*rr).toFixed(1)+'px;top:'+
        (37+Math.sin(ang)*rr).toFixed(1)+'px" title="'+esc(tg[i].name)+'"></i>';
    }
    var near=tg.length?tg[0]:null;
    push(card('Buying / wishlist radar',
      '<div class="oz-split"><div class="oz-scope">'+
        
        '<div class="oz-sweep"></div>'+blips+'</div>'+
      '<div class="oz-lines"><div class="oz-sum oz-vi">'+num(w.cards)+'</div>'+
      '<div class="oz-li oz-li-top"><span>'+
        (w.cards===1?'card wanted':'cards wanted')+
        (w.lines&&w.lines!==w.cards?' \u00b7 '+num(w.lines)+' printings':'')+
      '</span></div>'+
      (near&&near.t!=null&&near.now!=null
        ? '<div class="oz-li"><span>'+esc(near.name)+'</span></div>'+
          '<div class="oz-li"><span>'+(near.met
              ? '<b class="oz-hit">at target</b> \u00b7 '+esc(money(near.now))
              : esc(money(near.now))+' \u00b7 want '+esc(money(near.t)))+
          '</span></div>'
        : (w.quoted?'<div class="oz-li"><span>'+esc(money(w.now))+
            ' to buy</span></div>':''))+
      (w.met?'<div class="oz-li"><span><b class="oz-hit">'+num(w.met)+
        '</b> at or under target</span></div>':'')+
      '</div></div>','buying'));
  }else{
    push(card('Buying / wishlist radar',
      '<p class="oz-empty">Nothing on the wishlist. Mark a card as wanted and '+
      'it starts being watched here.</p>','buying'));
  }
  return out;
}

function dealsPanel(){
  var out=null, push=function(c){out=c;};
  /* ---- deals. The engine finds these; the panel only reports the count,
         because naming one as "underpriced" is a judgement the deals
         screen makes with the full picture in front of it. ---- */
  var dn=openDeals();
  push(card('Deals',
    '<div class="oz-deal">'+
      '<div class="oz-badge">'+svg(ICON.spark)+'</div>'+
      '<div><div class="t">'+(dn?num(dn)+' open '+(dn===1?'deal':'deals'):'No open deals')+'</div>'+
      '<div class="d">'+(dn
        ? 'Trades and purchases you have started and not yet closed.'
        : 'When you start a trade or a purchase it is tracked here until it closes.')+
      '</div></div>'+
    '</div>','deals'));
  return out;
}

function tradePanel(){
  var out=null, push=function(c){out=c;};
  /* ---- the scales ----
     The beam tips by the gap between the two piles, so the shape of the
     panel is the answer before you have read a figure. It is capped at
     nine degrees: past that it stops reading as a balance and starts
     reading as a broken one. ---- */
  var tr=tradeState();
  if(tr&&(tr.giveN||tr.getN)){
    var d=tr.give-tr.get;
    var big=Math.max(tr.give,tr.get,1);
    var tilt=Math.max(-9,Math.min(9,(d/big)*9));
    var even=Math.abs(d)<1;
    var pct=big?Math.abs(d)/big*100:0;
    var verdict=even?'Even trade'
      :(d>0?'You give '+money(d)+' more':'You get '+money(-d)+' more');
    push(card('Trade calculator',
      '<div class="oz-scale" style="--tilt:'+tilt.toFixed(2)+'deg">'+
        '<div class="oz-pan you"><span class="k">You give</span>'+
          '<span class="m">'+esc(money(tr.give))+'</span>'+
          '<span class="c">'+num(tr.giveN)+' '+(tr.giveN===1?'card':'cards')+'</span></div>'+
        '<div class="oz-beam" aria-hidden="true"><u></u><i></i></div>'+
        '<div class="oz-pan them"><span class="k">You get</span>'+
          '<span class="m">'+esc(money(tr.get))+'</span>'+
          '<span class="c">'+num(tr.getN)+' '+(tr.getN===1?'card':'cards')+'</span></div>'+
      '</div>'+
      /* It was a pill with a border, which on a panel made of buttons
         is a button. It is a readout: a rule in its own colour with the
         words under it, and nothing around them to press. */
      '<div class="oz-read '+(even?'ok':(d>0?'out':'in'))+'" role="status">'+
        '<b>'+esc(verdict)+'</b>'+
        (even?'':'<i>'+esc(pct.toFixed(1))+'% apart</i>')+'</div>','trade'));
  }else{
    push(card('Trade calculator',
      '<div class="oz-scale level" aria-hidden="true">'+
        '<div class="oz-pan you"><span class="k">You give</span>'+
          '<span class="m oz-dim">\u2014</span></div>'+
        '<div class="oz-beam"><u></u><i></i></div>'+
        '<div class="oz-pan them"><span class="k">You get</span>'+
          '<span class="m oz-dim">\u2014</span></div></div>'+
      '<p class="oz-empty">Nothing on the scales. Weigh two piles against '+
      'each other, in either region, before you agree to anything.</p>','trade'));
  }
  return out;
}

var PANEL={selling:sellingPanel, buying:buyingPanel, deals:dealsPanel,
            trade:tradePanel,   binder:binderPanel};

function paintRail(){
  var rail=buildRail();
  if(!rail)return;

  /* Full screen means full screen: on Digital Binder the column goes
     and the case takes the width it leaves. */
  var full=ask(function(){return ROUTE==='binder';},false);
  rail.hidden=full;
  if(full){railWas=null;return;}

  var keys=railKeys();
  var now=Date.now();
  /* Only the slot that actually changed hands swings in. The rail
     repaints on every price tick and every keystroke; swinging all four
     each time would be a column that never sits still.

     And it is remembered by the CLOCK, not by a flag. A route change
     fires several repaints in the first fifty milliseconds, each one
     rebuilding the column from nothing - so a flag cleared on the
     second pass took the animation with it, and the panel simply
     appeared. A timestamp plus a negative delay means every rebuild
     picks the animation up where it should be rather than starting it
     again, which is also why a rebuild halfway through does not stutter
     back to the top. */
  if(railWas)keys.forEach(function(k){
    if(railWas.indexOf(k)<0)railNew[k]=now;});
  railWas=keys.slice();
  Object.keys(railNew).forEach(function(k){
    if(now-railNew[k]>SWAP_MS||keys.indexOf(k)<0)delete railNew[k];});

  rail.innerHTML='';
  keys.forEach(function(k){
    var c=null;
    try{ c=PANEL[k](); }catch(e){ c=null; }
    if(!c)return;
    if(railNew[k]&&!stillMotion()){
      c.className+=' oz-swapin';
      c.style.animationDelay=(railNew[k]-now)+'ms';
    }
    rail.appendChild(c);
  });

  wireGo(rail);
}

/* ---- the brass rings, on the fold ----
   Measured, not assumed. The fold is where the two halves of the sheet
   meet, which is the left edge of the first cell of the right half less
   half a gap - not the middle of the panel, and not the middle of the
   sheet either once a gap is in play. A sheet with an odd number of
   columns has no fold, so it gets no rings rather than a row of brass
   down the middle of a card. */
function paintSpine(){
  var binder=D.querySelector('.binder');
  var page=D.getElementById('page');
  if(!binder||!page)return;
  var sp=binder.querySelector('.oz-rings-spine');
  var drop=function(){if(sp)sp.remove();};

  if(!page.classList.contains('spread')||
     !ask(function(){return ROUTE==='binder';},false))return drop();

  var cs=getComputedStyle(page);
  var cols=cs.gridTemplateColumns.split(' ').filter(Boolean).length;
  if(cols<4||cols%2)return drop();

  var kids=[].filter.call(page.children,function(n){
    return !n.classList.contains('cap-probe');});
  var first=kids[cols/2];
  if(!first)return drop();

  var br=binder.getBoundingClientRect();
  var pr=page.getBoundingClientRect();
  var gap=parseFloat(cs.columnGap||cs.gap)||0;
  /* An absolutely positioned child is placed against its container's
     PADDING box, and the case has a border. Measuring against the
     border box put the brass a pixel into the right-hand page. */
  var bs=getComputedStyle(binder);
  var bl=parseFloat(bs.borderLeftWidth)||0;
  var bt=parseFloat(bs.borderTopWidth)||0;
  var x=first.getBoundingClientRect().left-br.left-bl-gap/2;
  if(pr.height<40)return drop();

  /* one ring per 92px of sheet, so a tall spread is not held by five
     and a short one is not a brass ladder */
  var n=Math.max(3,Math.min(7,Math.round(pr.height/92)));

  if(!sp){
    sp=el('div','oz-rings-spine');
    sp.setAttribute('aria-hidden','true');
    binder.appendChild(sp);
  }
  if(sp.children.length!==n)
    sp.innerHTML=new Array(n+1).join('<i></i>');
  sp.style.left=x.toFixed(1)+'px';
  sp.style.top=(pr.top-br.top-bt).toFixed(1)+'px';
  sp.style.height=pr.height.toFixed(1)+'px';

  /* Then check, because the arithmetic above assumes the containing
     block is the case's padding box and that is not worth betting a
     visible misalignment on - a transform, a scrollbar or a sub-pixel
     border anywhere up the tree moves it. The fold is measurable, so
     the placement is measured and corrected rather than trusted. */
  var want=first.getBoundingClientRect().left-gap/2;
  var got=sp.getBoundingClientRect();
  var err=(got.left+got.width/2)-want;
  if(Math.abs(err)>0.5)sp.style.left=(x-err).toFixed(1)+'px';
}

/* ============================================================
   THE CUBE TURN

   index.html turns a page: the sheet is hinged at the spine and
   one half swings over like paper. That is the right motion for
   a binder made of paper, and it stays there.

   This app is not made of paper. Here the sheet is a face of a
   solid, and changing what is on it means turning the solid: a
   layer of tiles pivots a quarter turn on its own axis and the
   next layer follows, the way a cube is turned one face at a
   time. Each tile carries the card that was there on its front
   and the card that is coming on the side that rotates into
   view, so nothing fades and nothing is redrawn mid-flight -
   the new card was always on the other face.

   WHICH WAY IT TURNS MEANS SOMETHING:

     next page      columns spin LEFT,  staggered left to right
     previous page  columns spin RIGHT, staggered right to left
     the set itself changed (a filter, a sort, a different
     binder) - rows spin UP, staggered top to bottom

   So the axis tells you whether you moved through the pages or
   changed what the pages are made of, and the direction tells
   you which way you moved. A turn that looked the same either
   way would be decoration; this one answers a question.

   IT NEVER DELAYS THE ANSWER. The real grid underneath is
   already showing the new page before the first tile moves -
   the turn is played over a settled result, not in place of
   one. The first layer lands in 280ms and the whole turn is
   capped at 560ms however many columns there are, because this
   binder is used one-handed in a shop and a tap that has not
   visibly happened gets tapped again.
   ============================================================ */
var CUBE_MS=280, CUBE_STEP=32, CUBE_CAP=560;
var ROW_MS=480, ROW_STEP=130;
var cubeDepth=0, cubeSnap=null, cubeDir=null;

function cubeOn(){
  return !matchMedia('(prefers-reduced-motion:reduce)').matches;
}

/* Everything the turn needs about the sheet as it stands: where each
   tile is, how big it is, and a copy of what is on it. Taken before
   the engine empties the grid and again after it has refilled and
   settled, so the two sets line up tile for tile. */
function cubeSnapOf(grid){
  if(!grid)return null;

  /* LIST MODE DOES NOT TURN. It is the mode you switch to when you
     want to get through six thousand rows quickly, and a list of
     text is not a face of anything - there is no card to show on
     the other side, only a line of type. Rotating two dozen text
     rows would cost the one thing that mode is for. The sheet just
     changes, the way it always has. */
  if(grid.classList.contains('rows'))return null;

  var cs=getComputedStyle(grid);
  if(cs.display.indexOf('grid')<0)return null;
  var cols=cs.gridTemplateColumns.split(' ').filter(Boolean).length;
  /* the density probe is parked off-screen and holds no track - it is
     not one of the tiles and must not be turned as one */
  var kids=[].filter.call(grid.children,function(n){
    return !n.classList.contains('cap-probe');});
  if(!cols||cols<2||!kids.length)return null;
  var gr=grid.getBoundingClientRect();
  return {
    cols:cols,
    x:grid.offsetLeft, y:grid.offsetTop,
    w:grid.offsetWidth, h:grid.offsetHeight,
    cells:kids.map(function(n){
      var r=n.getBoundingClientRect();
      return {node:n.cloneNode(true),
              x:r.left-gr.left, y:r.top-gr.top,
              w:r.width, h:r.height};
    })};
}

/* An opaque ground behind every face. A card is opaque but the price
   under it is not, and neither are the gaps between them: through
   those the live grid showed and every caption was printed twice. */
function cubeGround(grid){
  for(var n=grid;n&&n.nodeType===1;n=n.parentNode){
    var c=getComputedStyle(n).backgroundColor;
    if(c&&c!=='transparent'&&!/^rgba\(0, 0, 0, 0\)$/.test(c))return c;
  }
  return getComputedStyle(D.body).backgroundColor||'#000';
}

function cubeFace(cell,cls,w,h,bg){
  var f=el('span','cz-face '+cls);
  f.style.width=w+'px';f.style.height=h+'px';f.style.background=bg;
  if(cell&&cell.node)f.appendChild(cell.node);
  return f;
}

/* ---- a row is one piece ----
   Turning each card on its own makes a sheet of sixteen separate little
   doors. On a cube a row is one piece of the thing: it turns about the
   middle of the whole strip, so the far end swings through depth and the
   near end comes at you. That is one object moving, which is what reads
   as alive - sixteen objects moving reads as a transition effect. */
function cubeRowFace(cells,cls,w,h,bg,top,left){
  var f=el('span','cz-face cz-rowface '+cls);
  var L=left||0;
  f.style.width=w+'px';f.style.height=h+'px';f.style.background=bg;
  cells.forEach(function(c){
    if(!c||!c.node)return;
    var n=c.node;
    n.style.position='absolute';
    n.style.left=(c.x-L)+'px';
    n.style.top=(c.y-top)+'px';
    n.style.width=c.w+'px';
    n.style.height=c.h+'px';
    n.style.margin='0';
    f.appendChild(n);
  });
  return f;
}

/* ---- how far through the file you are ----
   The stack of page edges down the outer sides of the case, thicker
   on the left the further in you are. It is the one thing a book
   tells you at a glance that a page number has to be read to say,
   and the case already had the leather and the brass without it.

   The vertical extent comes off the sheet rather than the panel: the
   toolbar is inside the case too, and edges running up past it would
   be paper beside the controls. ---- */
function bookEdges(){
  var binder=D.querySelector('.binder');
  if(!binder)return;
  var grid=D.getElementById('page');
  var clear=function(){
    binder.style.removeProperty('--oz-pg-t');
    binder.style.removeProperty('--oz-pg-h');
    binder.style.removeProperty('--oz-pg-l');
    binder.style.removeProperty('--oz-pg-r');};
  if(!grid||!ask(function(){return ROUTE==='binder';},false))return clear();
  /* A list is not a sheet. On a phone the binder opens as rows of type by
     default, and a stack of page edges running down fifteen hundred
     pixels of scrolling list is furniture around the wrong thing. */
  if(grid.classList.contains('rows')||grid.classList.contains('sets'))
    return clear();

  var br=binder.getBoundingClientRect(), pr=grid.getBoundingClientRect();
  if(pr.height<40)return clear();
  /* An absolutely positioned child is placed against the PADDING box,
     and the case has a border - the same correction the brass needs. */
  var bcs=getComputedStyle(binder);
  var bt=parseFloat(bcs.borderTopWidth)||0;
  var bl=parseFloat(bcs.borderLeftWidth)||0;
  var brw=parseFloat(bcs.borderRightWidth)||0;
  binder.style.setProperty('--oz-pg-t',(pr.top-br.top-bt).toFixed(1)+'px');
  /* the sheet's own sides, for anything that has to find a corner of
     the page rather than a corner of the panel */
  binder.style.setProperty('--oz-pg-l',(pr.left-br.left-bl).toFixed(1)+'px');
  binder.style.setProperty('--oz-pg-r',(br.right-pr.right-brw).toFixed(1)+'px');
  /* ---- the stack is as deep as the page, not as deep as the pockets ----
     Eight across on a fixed width decides a card's size, so a tall
     window leaves slack under the second row however the case is laid
     out. Edges that stopped at the last pocket turned that slack into
     a void with two short stubs of paper beside it. A page in a binder
     does not end at its last pocket either - it runs to the foot of
     the leaf, and the stack of pages behind it runs with it. So the
     edges go down to the bottom of the window, with the pager floating
     between them where the margin of the page would be. */
  var deep=Math.max(pr.height,
    window.innerHeight-pr.top-18);
  binder.style.setProperty('--oz-pg-h',deep.toFixed(1)+'px');

  var st=ask(function(){
    var n=(visible()||[]).length, per=Math.max(1,+PER||1);
    var pages=Math.max(1,Math.ceil(n/per));
    return {at:Math.min(Math.max(0,+page||0),pages-1),pages:pages};
  },null);
  var t=(st&&st.pages>1)?st.at/(st.pages-1):0;
  binder.style.setProperty('--oz-el',(3+15*t).toFixed(1)+'px');
  binder.style.setProperty('--oz-er',(3+15*(1-t)).toFixed(1)+'px');
}

/* ---- the corner you would put a finger under ----
   Everything else in here answers a tap you have already made. This
   is the one piece of motion that happens BEFORE one: rest on the
   pager and the outer corner of the page lifts, the way a corner
   lifts under a thumb before you commit to the turn. It is the whole
   of what a book offers that a list does not - the next page is a
   physical thing and it is right there - and the binder had no trace
   of it.

   Hover only, and deliberately. On a phone the turn starts on the
   same touch that would have shown the peek, so a peek there is an
   animation played over the top of the thing it was advertising; and
   a phone fires a false hover on tap, which would leave a corner
   standing up on the page you just turned to. Desktop gets the
   affordance, the phone gets the turn, and neither gets both. */
var peekSide='';
function bookPeek(){
  var binder=D.querySelector('.binder');
  if(!binder)return;
  var on=ask(function(){return ROUTE==='binder';},false);
  var pk=binder.querySelector('.oz-peek');
  if(!on){ if(pk)pk.remove(); peekSide=''; return; }
  if(!pk){
    pk=el('i','oz-peek');
    pk.setAttribute('aria-hidden','true');
    binder.appendChild(pk);
  }
  [['prev','l'],['next','r']].forEach(function(p){
    var b=D.getElementById(p[0]);
    if(!b||b.dataset.ozPeek)return;
    b.dataset.ozPeek='1';
    var set=function(v){
      peekSide=v;
      var box=D.querySelector('.binder .oz-peek');
      if(box)box.className='oz-peek'+(v?' on '+v:'');
    };
    b.addEventListener('mouseenter',function(){ if(!b.disabled)set(p[1]); });
    b.addEventListener('mouseleave',function(){ set(''); });
    b.addEventListener('focus',function(){ if(!b.disabled)set(p[1]); });
    b.addEventListener('blur',function(){ set(''); });
    /* and it must not be left standing on the page it advertised */
    b.addEventListener('click',function(){ set(''); });
  });
  /* the pager is rebuilt as the page count changes, and a disabled
     arrow has no page behind it to lift */
  var cur=D.getElementById(peekSide==='l'?'prev':'next');
  if(peekSide&&(!cur||cur.disabled)){
    peekSide='';
    pk.className='oz-peek';
  }
}

/* ============================================================
   A BOOK TURNS A PAGE

   The cube turn below is right for a sheet that is a face of a
   solid. It is wrong for a book, and on Digital Binder the sheet
   is a book: two facing pages with a gutter between them and
   brass down the fold.

   So when the sheet is a spread, the page turns the way paper
   turns. The right-hand page lifts at its outer edge, swings on
   the fold, and lands on the left. What you see on its way over
   is the page it was; what you see when it lands is the page it
   becomes - because the leaf carries the old right page on its
   front and the new left page on its back, which is what a leaf
   of paper is.

   Underneath, the new right page is already there, revealed as
   the leaf uncovers it. Nothing fades and nothing is redrawn
   mid-flight.

   Two shadows do the rest of the work. The leaf darkens as it
   turns edge-on to the light and brightens as it comes down, and
   it drags a shadow across the page it is uncovering. Without
   those it is a rectangle rotating; with them it is paper.
   ============================================================ */
/* Tens of times in a sitting, one-handed, in a shop. Seven hundred was
   a page turn you waited out; four-sixty answered the tap before you
   had thought about it, and then had nothing left over for the bend.

   Five-twenty is the compromise, and it is cheaper than it looks: the
   sheet underneath has ALREADY changed before a frame of this plays,
   so what the extra sixty milliseconds delays is the animation, never
   the answer. Tap through five pages quickly and each turn lands the
   one before it - you are never waiting on the leaf. */
var BOOK_MS=580;
var BOOK_HOLD=60;
var bkLand=null;

/* ============================================================
   THE CURL

   A sheet of paper is not a board, and one element cannot bend. So
   the leaf is cut into vertical strips and each strip is NESTED
   inside the one before it, hinged at its parent's outer edge.
   Nested transforms compose, so the strips stay welded however far
   they bend; a flat list of strips rotating about one shared origin
   tears itself open.

   None of the numbers below are typed in by hand. Three curves -
   how far round, how hard bent, how far off the spine - are sampled
   into keyframes, because a page does four distinct things on its
   way over (leaves briskly, HESITATES as it stands up against
   gravity, drops, lands soft) and that is one phase more than any
   single easing curve can hold.

   Settled in a standalone lab against the real card art rather than
   guessed at: 580ms, bend 300%, fourteen strips.
   ============================================================ */
var PG_GRAIN=14, PG_BEND=3, PG_STOPS=30;
var PG_CURL_DEG=34, PG_CONE_DEG=11, PG_LIFT_PX=42;
/* Which way the sheet bows. +1 is concave toward you: the free edge
   hangs back while the middle lifts, so the cards stay facing you
   through most of the swing. -1 throws the free edge ahead of the
   hinge, which is what a thumb flick really does, but at any serious
   bend it rolls the outer half past upright a quarter of the way in
   and you are watching the back of the page instead of the cards. */
var PG_BOW=1;
/* TURN  how far round it is. A real page leaves briskly, HESITATES as
         it stands up against gravity, then drops and lands soft. Fast,
         slow, fast, slow - four phases, which is one more than a cubic
         bezier can hold.
   CURL  how hard it is bent: leaning out hard while it is driven,
         slack through the top, then flexing the other way as it falls.
   LIFT  how far it rides off the hinge. Paper does not pivot flat on
         the desk, it comes up and settles.

   These three are the lab's, unchanged. They were tuned by eye there
   against every other motion and that is the version that was picked,
   so they are copied rather than re-derived. */
var PG_TURN=[[0,0],[.14,.22],[.34,.42],[.5,.52],[.7,.74],[.88,.94],[1,1]];
var PG_CURL=[[0,0],[.12,.72],[.24,1],[.42,.74],[.56,.26],[.7,-.18],
             [.84,-.46],[.93,-.18],[1,0]];
var PG_LIFT=[[0,0],[.18,.42],[.5,1],[.78,.5],[1,0]];
var PGB=[];

function pgCrom(p,u){
  var i=0;
  while(i<p.length-2&&u>p[i+1][0])i++;
  var a=p[i>0?i-1:0], b=p[i], c=p[i+1], d=p[i+2<p.length?i+2:p.length-1];
  var t=(u-b[0])/(c[0]-b[0]), t2=t*t, t3=t2*t;
  return .5*(2*b[1] + (c[1]-a[1])*t +
    (2*a[1]-5*b[1]+4*c[1]-d[1])*t2 + (3*b[1]-a[1]-3*c[1]+d[1])*t3);
}
/* The turn must never run backwards, whatever the spline wants to do
   between two control points. A page that hitches in reverse for one
   frame reads as a glitch, not as weight. */
function pgMono(p,u,seen){
  if(u<=0)return 0;
  var v=pgCrom(p,u);
  if(v<seen.v)v=seen.v; else seen.v=v;
  return v>1?1:v;
}

/* ---- where the paper actually reaches ----
   The new half underneath used to be painted in full from the first
   frame and left for the leaf to cover, on the assumption that a
   sheet at angle t hides what it hid at rest. It does not, so cards
   arrived early: the leaf curls and cones away from the page, and it
   pulls off the cards near the free edge well before it has swept
   past them.

   So the reveal is clipped to the leaf's real reach, walked the same
   way the leaf is drawn - each strip turned through its own angle,
   hinge plus its share of the curl, the same `face` the shading uses
   - and then PROJECTED. The projection is the part a flat cosine
   cannot see and the reason the first attempt still showed cards
   early by as much as a quarter of the page: the sheet rises most of
   its own width towards a viewer 3,000px away, and perspective
   magnifies its footprint by up to about 1.4 as it comes. Measured
   against markers on the rendered strips, cosine alone read 52 per
   cent covered where the paper really covered 80.

   The running maximum is what counts, because once the outer strips
   roll past upright they fold back over ground they still cover.

   This cannot be baked with the rest: every other keyframe here is a
   pure angle, but a projection needs real depth in pixels, so it
   depends on how wide the leaf actually is. It is cheap - thirty
   stops - and cached on that width, so it is computed once per
   window size rather than once per turn. */
var PG_WBEND=.65, PG_WLEAD=1.02;
var PG_WIPE=0;
function wipeCSS(lw,lh){
  lw=Math.round(lw); lh=Math.round(lh)||0;
  var key=lw+'x'+lh;
  if(PG_WIPE===key||!PGB||lw<2)return;
  PG_WIPE=key;
  var n=PG_GRAIN, bend=PG_BEND, b=PGB, d=3000, hy=lh/2;
  var cY=function(s){return Math.pow(s,1.8);};
  var cX=function(s){return Math.pow(s,2.4);};
  var wp=[], wpb=[], seen={v:0}, m, j, u, T, a, p, X, Z, ext, phi, dw;
  var cz, q, zz, sx;
  for(m=0;m<PG_STOPS;m++){
    u=m/(PG_STOPS-1);
    T=pgMono(PG_TURN,u,seen); a=pgCrom(PG_CURL,u);
    p=(u*100).toFixed(2)+'%';
    X=0; Z=pgCrom(PG_LIFT,u)*PG_LIFT_PX*bend; ext=0;
    for(j=0;j<n;j++){
      phi=(180*T - PG_BOW*a*PG_CURL_DEG*bend*cY((b[j]+b[j+1])/2))*
          Math.PI/180;
      dw=(b[j+1]-b[j])*lw;
      X+=dw*Math.cos(phi); Z+=dw*Math.sin(phi);
      /* The strips are coned about x as well as turned about y, so a
         point up at the top or down at the bottom of the sheet stands
         at a different depth from one on the midline - and it is the
         CORNER that covers a card, not the middle. The cone angle is
         cumulative and telescopes, so it is just cX at this strip's
         far edge; half the sheet's height either side of the midline
         is as far as it goes. */
      cz=hy*Math.sin(a*PG_CONE_DEG*bend*cX(b[j+1])*Math.PI/180);
      for(q=-1;q<2;q++){
        zz=Z+q*cz;
        sx=zz<d-1?X*d/(d-zz):X;
        if(sx>ext)ext=sx;
      }
    }
    /* Even with the cone in, the walk still reads a little short of
       the paper through the back half of the turn, because it follows
       one line down the sheet and the sheet is a curved surface whose
       widest point need not be on that line. Rather than walk a grid
       of it every frame, the curve is bent by the amount that was
       measured against markers on the rendered strips, and given two
       per cent of lead on top so the clip sits a little BEHIND the
       paper rather than a little ahead of it. Behind costs a narrow
       dark lip along the leading edge; ahead shows a sliver of the
       next card through paper that has not passed yet, which is the
       thing being fixed. */
    ext=Math.pow(Math.max(0,Math.min(1,ext/lw)),PG_WBEND)*PG_WLEAD;
    ext=Math.max(0,Math.min(1,ext))*100;
    wp.push(p+'{clip-path:inset(0 0 0 '+ext.toFixed(2)+'%)}');
    wpb.push(p+'{clip-path:inset(0 '+ext.toFixed(2)+'% 0 0)}');
  }
  var sn=D.getElementById('oz-wipe');
  if(!sn){sn=el('style');sn.id='oz-wipe';D.head.appendChild(sn);}
  sn.textContent='@keyframes bk-wipe{'+wp.join('')+'}'+
                 '@keyframes bk-wipe-b{'+wpb.join('')+'}';
}

function paperCSS(){
  if(D.getElementById('oz-paper'))return;
  var n=PG_GRAIN, bend=PG_BEND, b=[], i, j, m;
  for(i=0;i<=n;i++)b.push(Math.pow(i/n,.72));
  PGB=b;

  /* The curl is not spread evenly along the page. Near the hinge the
     sheet is almost flat and nearly all of the bend is in the last
     third, which is why the cumulative angle goes as s^1.8; a strip's
     own hinge is just the difference between its two ends.

     And it bows TOWARD you - the middle lifts while the free edge
     hangs back. Thrown the other way, which is what a thumb really
     does, any serious bend rolls the outer half past upright a
     quarter of the way in and you are watching the back of the page
     instead of your cards. */
  var cY=function(s){return Math.pow(s,1.8);};
  var cX=function(s){return Math.pow(s,2.4);};
  var css=[], fr, sh, bk, seen, u, T, a, z, p, face, mid, rev=[];

  for(j=0;j<n;j++){
    fr=[];sh=[];bk=[];seen={v:0};mid=(b[j]+b[j+1])/2;
    for(m=0;m<PG_STOPS;m++){
      u=m/(PG_STOPS-1);
      T=pgMono(PG_TURN,u,seen); a=pgCrom(PG_CURL,u); z=pgCrom(PG_LIFT,u);
      p=(u*100).toFixed(2)+'%';
      /* --bk-sgn is -1 turning forward and +1 turning back, so one set
         of keyframes serves both hinges. */
      /* Baked for one bend value rather than scaled by a CSS variable
         at run time. It has to be: the light on a strip depends on how
         far THAT strip has turned, and how far it has turned depends
         on the bend. Scaling the angles by a var while the shading
         stayed fixed painted a strip that had already rolled past
         upright as though it still faced you, which is what turned
         hard bends black. --bk-sgn only picks the hinge side. */
      fr.push(p+'{transform:'+(j===0
        ? 'translateZ('+(z*PG_LIFT_PX*bend).toFixed(2)+'px) '+
          'rotateY(calc(var(--bk-sgn) * '+
            (180*T - PG_BOW*a*PG_CURL_DEG*bend*cY(b[1])).toFixed(3)+'deg)) '
        : 'rotateY(calc(var(--bk-sgn) * '+
            (-PG_BOW*a*PG_CURL_DEG*bend*
              (cY(b[j+1])-cY(b[j]))).toFixed(3)+'deg)) ')+
        'rotateX('+(a*PG_CONE_DEG*bend*
          (cX(b[j+1])-cX(b[j]))).toFixed(3)+'deg)}');

      /* How far round THIS strip is - the hinge plus its own share of
         the curl. Lighting the whole leaf off the hinge's angle meant
         a strip that had already rolled past upright was still painted
         as though it faced you, which is what turned hard bends black.

         And light falls off as the COSINE of that angle, not in step
         with it. Straight proportion reads fine written down and puts
         the page half black by sixty degrees, which is nowhere near
         what a sheet tilted sixty degrees looks like.

         The ceilings are the lab's. They are high enough that the page
         genuinely darkens as it turns away, which is what made it read
         as paper rather than as a picture sliding about. */
      face=180*T - PG_BOW*a*PG_CURL_DEG*bend*cY(mid);
      sh.push(p+'{opacity:'+
        (.04+.6*Math.max(0,Math.min(1,1-Math.cos(face*Math.PI/180))))
        .toFixed(3)+'}');
      /* the back, lit by the same rule from the other side */
      bk.push(p+'{opacity:'+
        (.05+.62*Math.max(0,Math.min(1,1+Math.cos(face*Math.PI/180))))
        .toFixed(3)+'}');
    }
    css.push('@keyframes bk-k'+j+'{'+fr.join('')+'}',
      '@keyframes bk-s'+j+'{'+sh.join('')+'}',
      '@keyframes bk-r'+j+'{'+bk.join('')+'}',
      ':root[data-skin="onyx"] .bk-seg.s'+j+
        '{animation:bk-k'+j+' var(--bk-run,580ms) linear both}',
      ':root[data-skin="onyx"] .bk-seg.s'+j+'>.bk-clip>.bk-f>.bk-shade'+
        '{animation:bk-s'+j+' var(--bk-run,580ms) linear both}',
      ':root[data-skin="onyx"] .bk-seg.s'+j+'>.bk-clip.bk-rot>.bk-b>.bk-shade'+
        '{animation:bk-r'+j+' var(--bk-run,580ms) linear both}');
    rev.push('.bk-rev .bk-seg.s'+j,
      '.bk-rev .bk-seg.s'+j+'>.bk-clip>.bk-f>.bk-shade',
      '.bk-rev .bk-seg.s'+j+'>.bk-clip.bk-rot>.bk-b>.bk-shade');
  }

  /* The glint and the cast shadow belong to the page as a whole, so
     these two are shared across every strip. The shadow rides the same
     clock as the leaf: how much of the sheet below is still covered IS
     the leaf's angle, and given a curve of its own it ran ahead of the
     page casting it. */
  /* The glint sweeps towards the hinge, so it has to run the other
     way on a sheet hinged right. Same curve, mirrored. */
  var gl=[], glb=[], ca=[];seen={v:0};
  for(m=0;m<PG_STOPS;m++){
    u=m/(PG_STOPS-1);
    T=pgMono(PG_TURN,u,seen); a=pgCrom(PG_CURL,u);
    p=(u*100).toFixed(2)+'%';
    gl.push(p+'{opacity:'+(Math.max(0,a)*.75).toFixed(3)+
      ';transform:translateX('+((.95-1.55*T)*100).toFixed(2)+'%)}');
    glb.push(p+'{opacity:'+(Math.max(0,a)*.75).toFixed(3)+
      ';transform:translateX('+(-(.95-1.55*T)*100).toFixed(2)+'%)}');
    ca.push(p+'{opacity:'+(.85*Math.pow(1-T,1.35)).toFixed(3)+
      ';transform:translateZ(-1px) scaleX('+
      Math.max(.04,1-.97*T).toFixed(3)+')}');
  }
  css.push('@keyframes bk-gl{'+gl.join('')+'}',
    '@keyframes bk-gl-b{'+glb.join('')+'}',
    ':root[data-skin="onyx"] .bk-back .bk-gloss'+
      '{animation-name:bk-gl-b}',
    '@keyframes bk-cast{'+ca.join('')+'}',
    ':root[data-skin="onyx"] .bk-gloss'+
      '{animation:bk-gl var(--bk-run,580ms) linear both}',
    ':root[data-skin="onyx"] .bk-cast'+
      '{animation:bk-cast var(--bk-run,580ms) linear both}');


  /* One page arriving plays the same turn backwards. This has to be
     generated HERE: every rule above sets `animation` as a shorthand,
     which silently resets direction to normal, and they out-rank
     anything hand-written in the stylesheet because they carry more
     classes. A reverse rule that loses on specificity does not warn
     you - the page just comes home the wrong way round. */
  rev.push('.bk-rev .bk-gloss','.bk-rev .bk-cast');
  css.push(':root[data-skin="onyx"] '+
    rev.join(',:root[data-skin="onyx"] ')+'{animation-direction:reverse}');

  var st=D.createElement('style');
  st.id='oz-paper';
  st.textContent=css.join('\n');
  D.head.appendChild(st);
}

/* ---- and a phone is not a desk ----
   The book needs a screen that can hold one. Below that it is not a
   smaller book, it is a worse page change: the strips cost a couple
   of thousand nodes a tap, the leaf is a single column with no facing
   page to land on, and the whole thing plays over the cards you were
   trying to read on a screen where they are already small.

   Height counts as much as width. A phone held sideways is wide
   enough and nowhere near tall enough, and a book in a letterbox is
   the one case that looks worse the more correctly it is drawn.

   Under the gate the turn simply does not happen - the sheet is
   already the page you asked for before any of this is reached, so
   the tap is answered instantly, which is the right answer on a
   phone in a shop anyway. */
var BOOK_MIN_W=760, BOOK_MIN_H=520;
function bookFits(){
  /* Reduced motion belongs HERE, not only in the stylesheet. The
     stylesheet hid the finished stage, which is the right picture and
     the wrong amount of work: two thousand nodes were still being
     built, laid out and thrown away on every tap to draw something
     nobody was going to see. Refused up here the page simply changes,
     which is what the setting is asking for. */
  try{
    if(window.matchMedia&&
       matchMedia('(prefers-reduced-motion:reduce)').matches)return false;
  }catch(e){}
  return window.innerWidth>=BOOK_MIN_W&&window.innerHeight>=BOOK_MIN_H;
}

function bookTurn(grid,dir,snap,now){
  if(!bookFits())return false;
  /* Only a page MOVE. A filter changing what the pages are made of is
     not a page being turned, and neither is a resize. */
  if(!dir)return false;
  if(!ask(function(){return ROUTE==='binder';},false))return false;
  var cols=now.cols;
  var W=Math.max(snap.w,now.w);
  var H=Math.max(snap.h,now.h);
  if(W<80||H<60)return false;

  /* ---- and a sheet with no fold is still a book ----
     Below 760 there is no spread: one page at a time, which is what a
     phone holds. The earlier version refused those outright and the
     cube turn caught them, so the binder flipped like a book on a
     desk and like a Rubik's cube in the hand - the same tap answered
     two different ways depending on which window you were in.

     There is no second half to swing onto, so the whole sheet is the
     leaf and the hinge is the left edge of the case. Forward, the page
     you are leaving lifts and goes over, uncovering the one you asked
     for; back, the page you asked for comes in over the one you were
     on. Past ninety degrees the leaf is beyond the hinge and the
     stage's own clip takes it, which is why its reverse is never
     drawn: there is nothing printed on the back of a page you are
     only passing. */
  /* ---- one sheet, not two facing pages ----
     This used to turn like a real binder: the right half lifted, swung
     across, and its back arrived as the new left half. That is honest
     book physics and it is the wrong physics here, because a page in
     this app is the WHOLE eight-wide sheet. Cards 9-14 are a single
     run across all eight columns, not two facing pages. So a real book
     turn put cards 1-4 beside cards 9-12 for the length of the turn -
     two different pages on screen at once, which is what read as the
     next page appearing before the turn had happened. Slowing the
     reveal only made that less startling; nothing could make it right,
     because the halves were genuinely showing different pages.

     Both halves belong to one page, so both leave together: the leaf
     is the entire sheet and the hinge is the outer edge of the case.
     The gutter and its rings stay exactly where they are - they are
     the binder's middle, not a fold to turn about.

     This also puts the curl back on a full-width leaf, which is the
     width those bend and grain settings were judged at. */
  var two=grid.classList.contains('spread')&&cols>=4&&cols%2===0;
  var fold=0;
  if(two){
    var L=snap.cells[cols/2-1], R=snap.cells[cols/2];
    if(!L||!R)return false;
    fold=(L.x+L.w+R.x)/2;
    if(fold<40||W-fold<40){two=false;fold=0;}
  }

  var host=grid.parentNode;
  var bg=cubeGround(grid);
  /* ---- the leaf is always the page you are leaving ----
     Going back used to hand the NEW page to the leaf and run the turn
     in reverse, so the page you asked for swung in on the leaf and
     was on screen through the whole of it. That is a real backward
     turn, but it cannot honour "finish the turn before the next page
     shows", because there the leaf IS the next page.

     So both directions now turn the page you are leaving away, and
     only the hinge moves: forward it is the left edge of the case and
     the sheet goes over to the left, back it is the right edge and
     the sheet goes over to the right. That is what turning back
     actually looks like, it keeps the direction legible, and it
     leaves nothing of the new page on screen until the turn is done.
     --bk-sgn and .bk-back carry the whole of the difference. */
  var back=(dir==='tl');
  var arrive=false;

  /* Which cells belong to which half. Index, not geometry: the grid
     fills row by row, so a cell's column is its index modulo the count
     and that holds however the row wrapped. */
  var half=function(cells,right){
    return cells.filter(function(c,i){
      return right ? (i%cols)>=cols/2 : (i%cols)<cols/2; });
  };

  var lw=two?(back?fold:(W-fold)):W;      /* the leaf's own width */
  var leafLeft=(two&&!back)?fold:0;
  /* Where a back-face child has to sit. The face is flipped 180 about
     its own middle and the leaf is flipped 180 about its hinge, and the
     two together put a child back the right way round - at an offset
     that is this and nothing cleverer. */
  var backOff=back?(-fold):(lw-fold);

  var put=function(host,cells,dx){
    cells.forEach(function(c){
      if(!c||!c.node)return;
      var n=c.node;
      n.style.position='absolute';
      n.style.left=(c.x+dx)+'px';
      n.style.top=c.y+'px';
      n.style.width=c.w+'px';
      n.style.height=c.h+'px';
      n.style.margin='0';
      host.appendChild(n);
    });
  };

  var stage=el('div','bk-stage'+(back?' bk-back':'')+
    (two?'':' bk-one')+(arrive?' bk-rev':''));
  stage.setAttribute('aria-hidden','true');
  stage.style.cssText='left:'+snap.x+'px;top:'+snap.y+'px;'+
    'width:'+W+'px;height:'+H+'px;--bk-run:'+BOOK_MS+'ms';

  /* the halves that stay put: the one you are turning away from on one
     side, the one you are turning towards already finished on the other.
     With one page there is no half that stays - what lies under the leaf
     is the whole of the other page. */
  var under=el('div','bk-under');
  under.style.background=bg;
  /* ---- only the half that stays ----
     The half the leaf carries off leaves bare ground behind it, and
     that is the whole point: you see the empty case where the page
     was, not the page you are going to. The other half has not moved
     and is still the page you were on, so it is drawn and stays put.
     Forward the leaf takes the right half and the left stays; back it
     takes the left and the right stays. */
  if(two){
    /* the half that has not moved, still the page you were on */
    put(under, half(snap.cells, back), 0);
    /* ---- and the half the leaf is clearing shows the new page ----
       This was bare, so the side the leaf had already swung off was
       black until the turn landed. By the time the sheet is two
       thirds over, the columns it has finished clearing have been
       uncovered for a while and should be showing what is under
       them - that is the whole of what turning a page reveals.

       The reason it was bare is gone. What was wrong before was the
       WHOLE next page being up from the first frame, both halves,
       because the live grid sat behind the stage showing it. The
       grid is hidden for the turn now and the fold is the gutter, so
       what shows here is only ever the half the leaf has actually
       uncovered, a strip at a time, at the speed the leaf uncovers
       it. The half that has not moved is still the old page until
       the turn lands.

       And it is clipped to where the leaf has reached, so a card is
       uncovered by the paper passing over it rather than sitting
       there waiting for the paper to leave. The wrapper is the leaf's
       own box, so the clip is measured against the half rather than
       the whole stage; the two hinges clip from opposite edges, which
       is the only thing that differs between them. */
    var nw=el('div','bk-new');
    nw.style.left=leafLeft+'px';
    nw.style.width=lw+'px';
    nw.style.animationName=back?'bk-wipe-b':'bk-wipe';
    under.appendChild(nw);
    put(nw, half(now.cells, !back), -leafLeft);
  }else{
    /* ---- and nothing waits underneath ----
       This held the page you were turning towards, ready to be
       uncovered as the leaf lifted off it. That is how a book works
       and it is not what was asked for: the next page was on screen
       from the first frame, revealed a strip at a time.

       So the ground stays bare. The leaf takes the old page away,
       the empty binder is all that is behind it, and the new page
       does not exist anywhere on screen until land() brings the grid
       back - which is a beat after the turn ends, because land runs
       at BOOK_MS plus 200. That pause on the bare binder IS the
       short dark moment: you see the page leave, you see the empty
       case, then the next page is there.

       It is also less work, not more - eight card copies that used
       to be built, placed and carried for every tap are simply
       never made. */
  }

  /* and the shadow the leaf drags off the half it is uncovering.
     Turning forward the leaf is the right-hand page lifting, so the
     right half is what comes out from under it; turning back it is the
     left. Darkest at the fold, where the leaf is still touching.

     It reaches less than half way across that page. A lifted sheet
     throws a wedge near the fold, not a curtain over the whole side,
     and at full width this WAS most of what read as the turn going
     black - the cards you were turning towards spent the first third
     of it in shade. */
  var cast=el('i','bk-cast'+(back?' l':' r'));
  var cw=Math.round((two?fold:lw)*.44);
  cast.style.cssText=two
    ?(back?'left:'+(fold-cw)+'px;width:'+cw+'px'
          :'left:'+fold+'px;width:'+cw+'px')
    :(back?'right:0;width:'+cw+'px':'left:0;width:'+cw+'px');

  paperCSS();
  wipeCSS(lw,H);
  /* Nothing is scaled per leaf any more. The curl is baked into the
     keyframes at one bend, because the shading has to agree with the
     angles it is lighting; --bk-sgn picks the hinge side and that is
     the whole of it. The leaf is the full sheet, which is the width
     these settings were judged at. */
  var leaf=el('div','bk-leaf');
  leaf.style.cssText='left:'+leafLeft+'px;width:'+lw+'px;height:'+H+'px;'+
    '--bk-sgn:'+(back?1:-1);

  /* The two masters, built once out of the real nodes. Every strip
     after the first gets a clone of these. */
  var face=el('div','bk-f');face.style.background=bg;
  put(face, two?(back?half(snap.cells,false):half(snap.cells,true))
               :(arrive?now:snap).cells, -leafLeft);
  var rev=el('div','bk-b');rev.style.background=bg;
  /* One page has no printed reverse - past ninety degrees the leaf is
     behind the hinge and clipped away, so this is the paper itself. */
  /* and nothing on the reverse. It used to carry the other half of
     the page you asked for, so the leaf turned over and there it
     was - the book being honest, and the opposite of what is wanted
     here. Past ninety the leaf is beyond the hinge and the stage's
     clip takes it anyway. */

  /* Where each card sits across the leaf, so a strip can drop the art
     it will never show before the copy is ever put in the document.
     The layout has to stay - the cards are absolutely placed and the
     clip would not know the difference - but the images do not.
     Without this, fourteen strips would mean fourteen full sets of
     card images on every tap. */
  var spanOf=function(host){
    return [].map.call(host.children,function(n){
      var L=parseFloat(n.style.left)||0, w=parseFloat(n.style.width)||0;
      return [L,L+w];
    });
  };
  var fSpan=spanOf(face), rSpan=spanOf(rev);
  var strip=function(copy,span,a,z){
    var kids=copy.children,k,im;
    for(k=0;k<kids.length;k++){
      if(!span[k]||span[k][1]>=a-2&&span[k][0]<=z+2)continue;
      im=kids[k].querySelector&&kids[k].querySelector('img');
      if(im&&im.parentNode)im.parentNode.removeChild(im);
    }
  };

  /* The shade and the glint go on the masters HERE: after the spans
     have been measured off the cards, so they are never mistaken for
     one, and before a single clone is taken.

     Appended inside the loop instead, they landed on the master on the
     first pass - and the master is what every later strip is cloned
     from, so each of those arrived carrying a shade and a glint
     already and was then given a second set of its own. Thirteen of
     the fourteen strips were shaded twice and glossed twice, which is
     both darker than the lab and forty animations that never needed
     to exist. The lip is not here because only the last strip has an
     outer edge to catch the light. */
  face.appendChild(el('i','bk-shade'));
  face.appendChild(el('i','bk-gloss'));
  rev.appendChild(el('i','bk-shade'));

  var n=PGB.length-1, node=leaf, i, d0, d1, w, last, seg, a, ab, sw;
  var dAt=function(k){return k>=n?lw:Math.round(lw*PGB[k]);};
  var sheet=function(master,span,cls,off,drop){
    var c=drop?master.cloneNode(true):master, box=el('div','bk-clip'+cls);
    if(drop)strip(c,span,off,off+sw);
    c.style.cssText='left:'+(-off)+'px;width:'+lw+'px;height:'+H+'px;'+
      'background:'+bg;
    box.appendChild(c);
    return {box:box,sheet:c};
  };

  for(i=0;i<n;i++){
    d0=dAt(i); d1=dAt(i+1); w=d1-d0; last=(i===n-1);
    if(w<1)w=1;
    sw=w+(last?0:1);
    seg=el('div','bk-seg s'+i);
    /* Measured from the hinge either way: `left` when the fold is on
       the left, `right` when it is on the right. Each strip is drawn
       a pixel past its own child's hinge so two antialiased 3D
       surfaces cannot leave a hairline of desk between them. */
    seg.style.cssText=(back?'right:':'left:')+(i?dAt(i)-dAt(i-1):0)+'px;'+
      'width:'+sw+'px;height:'+H+'px';

    /* Which slice of the leaf this strip shows. The reverse is the
       mirror of it: the back face is flipped about the strip's own
       middle, so the band it has to carry is the one the same distance
       in from the OTHER edge. Mirroring each strip in place comes out
       identical to mirroring the whole leaf at once - which is what
       makes cutting the leaf up safe at all. */
    a=back?(lw-d1-(last?0:1)):d0;
    ab=lw-a-sw;

    var F=sheet(face,fSpan,'',a,i>0);
    if(last)F.sheet.appendChild(el('i','bk-lip'));

    var B=sheet(rev,rSpan,' bk-rot',ab,i>0);
    if(last)B.sheet.appendChild(el('i','bk-lip'));

    seg.appendChild(F.box);seg.appendChild(B.box);
    node.appendChild(seg);
    node=seg;
  }

  stage.appendChild(under);stage.appendChild(cast);stage.appendChild(leaf);

  /* A second tap does not queue behind the first. Keyframes restart
     from zero rather than retargeting, so a turn already running is
     landed outright - its own cleanup, in full - and this one starts
     from the settled sheet. Both writes, no read between them, so the
     height never lapses and nothing below the case moves. */
  if(bkLand)bkLand();
  grid.style.minHeight=H+'px';

  /* ---- the sheet itself stands down while the page is in the air ----
     The engine has already re-rendered the grid to the page you asked
     for by the time this runs - that is how `now` has any cells to
     hand to the leaf at all. So for the whole of the turn there were
     TWO copies of the new page on screen: the one under the leaf,
     waiting to be uncovered, and the grid's own, sitting flat and
     sharp and finished in the same place.

     That second copy is what arrived early. It is not behind the
     turn, it is beside it in the same box, so it showed through every
     gap the leaf left - between the strips, past the cast, around the
     edges of the sheet - and read as the next page being brought to
     the front while the old one was still going over.

     Only the stage should be visible while a page is turning: the
     leaf in front, and the page being uncovered behind it. The grid
     comes back the instant the turn lands, which is also the instant
     the stage is taken away, so the sheet is never absent for a
     frame. visibility, not display - the grid keeps its box, so
     nothing below the case can move. */
  grid.style.visibility='hidden';
  host.insertBefore(stage,grid.nextSibling);

  var done=false;
  var land=function(){
    if(done)return;done=true;
    if(bkLand===land)bkLand=null;
    if(stage.parentNode)stage.parentNode.removeChild(stage);
    grid.style.minHeight='';
    grid.style.visibility='';
    /* ---- and the rows go in on the side that never opened ----
       The half the leaf cleared has been showing the new page since
       it cleared it, so animating that half again here would be the
       same cards fading in twice. It is the OTHER half that changes
       in this frame - it carried the old page through the whole turn
       - so that is the half the rows go into, the far row behind the
       near one. Marked per card rather than by a column selector,
       because the column count is not fixed. Taken off again so a
       later render is not animated by it. */
    var kids=grid.children, i, n, wipe=[];
    for(i=0;i<kids.length;i++){
      n=kids[i];
      if(two&&(((i%cols)>=cols/2)!==back))continue;
      n.classList.add('bk-in');
      if(i>=cols)n.classList.add('bk-in-2');
      wipe.push(n);
    }
    setTimeout(function(){
      for(var j=0;j<wipe.length;j++){
        wipe[j].classList.remove('bk-in');
        wipe[j].classList.remove('bk-in-2');}
    },460);
  };
  bkLand=land;
  /* The dark beat, deliberately. The sheet turns a full 180 about its
     own edge, and the stage clips to the sheet, so it is out of sight
     once it passes ninety - about 350ms in. Everything after that is
     the empty binder. The old +200 was a safety margin picked when
     something was still being uncovered under the leaf; with bare
     ground behind it, it was simply dead time on top of the turn's
     own invisible tail.

     BOOK_HOLD is how long the empty case is held AFTER the keyframes
     end. Keep it short: this is tapped one-handed in a shop, and a
     pause the user did not ask for reads as the app thinking. */
  setTimeout(land,BOOK_MS+BOOK_HOLD);
  leaf.addEventListener('animationend',function(){setTimeout(land,20);});
  return true;
}

function cubeTurn(grid,dir,snap){
  var host=grid&&grid.parentNode;
  if(!host||!snap)return;
  var now=cubeSnapOf(grid);
  if(!now)return;

  /* A turn only reads as a turn when the shape it is turning stayed
     the same. If the layout re-flowed under it - the window resized,
     the density changed - the tiles no longer line up and a quarter
     turn would be nonsense, so the new sheet is simply there. */
  if(!sameSheet(now,snap))return;

  /* A book turns first refusal. It answers false for anything that is
     not a page moving, and the cube takes those. */
  try{ if(bookTurn(grid,dir,snap,now))return; }catch(e){}

  /* ---- and inside the binder, nothing else turns ----
     The cube is the Overview's motion: up there the sheet is a preview
     that changes on its own clock, and a slice going over says "this
     is alive" about something you are not steering.

     In here you steered it, and the only thing that should ever answer
     is paper. bookTurn above takes every page move there is now - two
     pages or one - so anything reaching this line in the binder is NOT
     a page move: a filter changing what the pages are made of, the
     window resizing, the fit settling on a different number of rows.
     None of those is a turn, and a quarter-turn of the whole sheet
     when the row count changed is how a Rubik's cube got into a book.
     The sheet simply becomes what it became. */
  if(ask(function(){return ROUTE==='binder';},false))return;

  var cols=now.cols;
  var rows=Math.ceil(Math.max(snap.cells.length,now.cells.length)/cols);
  var vertical=!dir;
  var back=dir==='tl';
  var bg=cubeGround(grid);

  /* the stagger closes up as the sheet gets wider, so a twelve-column
     desktop turn does not take twice as long as a six-column one */
  var layers=vertical?rows:cols;
  var step=Math.min(CUBE_STEP,Math.max(12,(CUBE_CAP-CUBE_MS)/Math.max(1,layers-1)));

  var stage=el('span','cz-stage');
  stage.style.cssText='left:'+snap.x+'px;top:'+snap.y+'px;'+
    'width:'+snap.w+'px;height:'+Math.max(snap.h,now.h)+'px';
  stage.setAttribute('aria-hidden','true');

  /* Per card: in the binder proper a turn answers a tap, and a smaller
     piece lands sooner. The Overview never gets here - up there a turn
     comes from the preview clock, which turns one slice at a time. */
  {
  var n=Math.max(snap.cells.length,now.cells.length);
  for(var i=0;i<n;i++){
    var was=snap.cells[i], is=now.cells[i];
    var box=is||was;
    if(!box)continue;
    var col=i%cols, row=Math.floor(i/cols);

    var cell=el('span','cz-cell');
    cell.style.cssText='left:'+box.x+'px;top:'+box.y+'px;'+
      'width:'+box.w+'px;height:'+box.h+'px';

    /* half the tile, because the pivot runs through its middle */
    var d=(vertical?box.h:box.w)/2;
    var front=cubeFace(was,'cz-a',box.w,box.h,bg);
    var incoming=cubeFace(is,'cz-b',box.w,box.h,bg);

    /* The rotation is named, not handed in as a variable, so the
       compositor will take it. See the note by .cz-spin. */
    var spin=el('span','cz-spin'+
      (vertical?' cz-x':(back?' cz-yb':'')));

    if(vertical){
      /* the layer tips away from you at the top; the card coming in
         is waiting on the underside */
      front.style.transform='translateZ('+d+'px)';
      incoming.style.transform='rotateX(-90deg) translateZ('+d+'px)';
    }else if(back){
      front.style.transform='translateZ('+d+'px)';
      incoming.style.transform='rotateY(-90deg) translateZ('+d+'px)';
    }else{
      front.style.transform='translateZ('+d+'px)';
      incoming.style.transform='rotateY(90deg) translateZ('+d+'px)';
    }

    var layer=vertical?row:(back?(cols-1-col):col);
    spin.style.setProperty('--cz-wait',Math.round(layer*step)+'ms');
    spin.style.setProperty('--cz-run',CUBE_MS+'ms');
    spin.appendChild(front);spin.appendChild(incoming);
    cell.appendChild(spin);
    stage.appendChild(cell);
  }
  }

  if(!stage.children.length)return;

  /* the sheet underneath must not change height while the stage is
     standing over it, or the pager jumps and everything below shifts */
  var lockedTo=Math.max(snap.h,now.h);
  grid.style.minHeight=lockedTo+'px';

  host.insertBefore(stage,grid.nextSibling);

  var done=false;
  var land=function(){
    if(done)return;done=true;
    if(stage.parentNode)stage.parentNode.removeChild(stage);
    grid.style.minHeight='';
  };
  /* the last layer to start is the last to finish */
  var rowMode=!!stage.querySelector('.cz-rowcell');
  var total=rowMode?(ROW_MS+ROW_STEP*Math.max(0,rows-1))
                   :(CUBE_MS+step*Math.max(0,layers-1));
  setTimeout(land,total+220);          /* and a fallback if the tab slept */
  var last=stage.lastChild;
  if(last)last.addEventListener('animationend',function(){
    setTimeout(land,30);});
}


/* Only one turn is ever in flight. Tapping next twice quickly should
   land you two pages on, not leave a stage from the first tap sitting
   over the result of the second. */

/* ============================================================
   ONE SLICE AT A TIME

   A cube is not turned by spinning the whole thing. You turn one
   slice, look at it, turn another. Both rows going over together -
   even 130ms apart - reads as the page flipping, which is what the
   binder proper already does when you tap Next.

   So on the preview a tick turns ONE row. The page underneath moves
   on the first row's tick, and the rows that have not had their turn
   yet keep showing the old cards on a layer of their own, so the
   sheet stays coherent while it is half old and half new. Four
   seconds later the next row goes over and the layer loses a band.
   When the last band is gone the sheet is wholly the new page and the
   next tick starts the cycle again.
   ============================================================ */
/* 620 read as a flick. A page has weight: it takes a moment to leave the
   flat, most of the time is spent mid-arc, and it settles rather than
   stops. 780ms with an eased curve at both ends is the difference
   between a transition and a page turning. */
var SLICE_MS=780;
var sliceIx=0, sliceHold=null, sliceSnap=null, sliceRows=1, sliceCols=1,
    sliceArm=false, sliceAxis='row', sliceN=1;

function sameSheet(a,b){
  return !!a&&!!b&&a.cols===b.cols&&
    Math.abs(a.w-b.w)<=1&&Math.abs(a.h-b.h)<=1&&
    Math.abs(a.x-b.x)<=1&&Math.abs(a.y-b.y)<=1;
}

function sliceDrop(){
  if(sliceHold&&sliceHold.parentNode)sliceHold.parentNode.removeChild(sliceHold);
  sliceHold=null;sliceSnap=null;sliceIx=0;
}

/* How many slices an axis cuts the sheet into. Rows: one per row. For
   the other axis the unit is the PAGE, not the column - a spread is two
   pages and turning one of them is a thing a binder does, where turning
   the fourth column of twelve is a thing nothing does, and twelve ticks
   at four seconds each is nearly a minute to get through one spread. */
function sliceCount(axis,cols,rows){
  /* One row, or one COLUMN. It used to cut the sheet in half down the
     middle and swing four columns at once, on the reasoning that the
     unit either way is the page. It is not: a row goes over as one row,
     so a column should go over as one column. */
  return axis==='row'?Math.max(1,rows):Math.max(1,cols);
}

/* The cells in one slice, and the box they sit in. */
function sliceBox(snap,now,cols,rows,axis,idx){
  var was=[],is=[],L=null,T=null,R=null,B=null;
  for(var r=0;r<rows;r++)for(var c=0;c<cols;c++){
    var mine=axis==='row'?(r===idx):(c===idx);
    if(!mine)continue;
    var i=r*cols+c;
    var w=snap.cells[i], n=now?now.cells[i]:null;
    if(w)was.push(w);
    if(n)is.push(n);
    var box=n||w;
    if(!box)continue;
    if(L===null||box.x<L)L=box.x;
    if(T===null||box.y<T)T=box.y;
    if(R===null||box.x+box.w>R)R=box.x+box.w;
    if(B===null||box.y+box.h>B)B=box.y+box.h;
  }
  if(L===null)return null;
  return {was:was,is:is,left:L,top:T,w:R-L,h:B-T};
}

/* The slices still waiting their turn, held over the live sheet. */
function sliceLayer(snap,now,cols,rows,axis,bg){
  var lay=el('span','cz-stage cz-hold');
  lay.style.cssText='left:'+snap.x+'px;top:'+snap.y+'px;'+
    'width:'+snap.w+'px;height:'+Math.max(snap.h,now.h)+'px;z-index:5';
  lay.setAttribute('aria-hidden','true');
  var n=sliceCount(axis,cols,rows);
  for(var k=1;k<n;k++){
    var b=sliceBox(snap,null,cols,rows,axis,k);
    if(!b)continue;
    var band=cubeRowFace(b.was,'cz-hold-row',b.w,b.h,bg,b.top,b.left);
    band.style.left=b.left+'px';band.style.top=b.top+'px';
    band.setAttribute('data-row',String(k));
    lay.appendChild(band);
  }
  return lay.childElementCount?lay:null;
}

/* One slice over, on its own, slowly.

   The axis decides which way it goes and how deep the perspective has to
   be. A slice swings half its own rotating dimension through depth, and
   the near half grows by however much that is against the perspective -
   so a flat wide row at 1250 and a tall page-high column at 1250 do not
   look like the same move at all; the column balloons. Tying the
   perspective to the slice keeps both at about an eighth. */
function sliceTurn(grid,snap,now,cols,rows,axis,idx,bg){
  var host=grid&&grid.parentNode;
  if(!host)return;
  var b=sliceBox(snap,now,cols,rows,axis,idx);
  if(!b)return;
  var vert=axis!=='row';
  var d=(vert?b.w:b.h)/2;
  var persp=Math.max(900,Math.round(d*9.5));
  var stage=el('span','cz-stage cz-slice');
  stage.style.cssText='left:'+snap.x+'px;top:'+snap.y+'px;'+
    'width:'+snap.w+'px;height:'+Math.max(snap.h,now.h)+'px';
  stage.setAttribute('aria-hidden','true');
  var cell=el('span','cz-cell cz-rowcell');
  /* The vanishing point lives on the slice's own box, where
     perspective() used to measure it from, and nowhere near the
     animation. */
  cell.style.cssText='left:'+b.left+'px;top:'+b.top+'px;'+
    'width:'+b.w+'px;height:'+b.h+'px;perspective:'+persp+'px';
  var front=cubeRowFace(b.was,'cz-a',b.w,b.h,bg,b.top,b.left);
  var incoming=cubeRowFace(b.is,'cz-b',b.w,b.h,bg,b.top,b.left);
  var spin=el('span','cz-spin'+(vert?'':' cz-x'));
  front.style.transform='translateZ('+d+'px)';
  if(vert){
    incoming.style.transform='rotateY(90deg) translateZ('+d+'px)';
  }else{
    incoming.style.transform='rotateX(-90deg) translateZ('+d+'px)';
  }
  spin.style.setProperty('--cz-wait','0ms');
  spin.style.setProperty('--cz-run',SLICE_MS+'ms');
  spin.appendChild(front);spin.appendChild(incoming);
  cell.appendChild(spin);
  stage.appendChild(cell);
  host.appendChild(stage);
  setTimeout(function(){
    if(stage.parentNode)stage.parentNode.removeChild(stage);
  },SLICE_MS+120);
}

/* The page has just moved under us. Hold the slices that have not had
   their turn, and send the first one over. */
function sliceBegin(grid,snap){
  var now=cubeSnapOf(grid);
  if(!sameSheet(now,snap)){sliceDrop();return;}
  var cols=now.cols;
  var rows=Math.ceil(Math.max(snap.cells.length,now.cells.length)/cols);
  var bg=cubeGround(grid);
  sliceRows=rows;sliceCols=cols;sliceSnap=snap;
  sliceN=sliceCount(sliceAxis,cols,rows);
  if(sliceN>1){
    sliceHold=sliceLayer(snap,now,cols,rows,sliceAxis,bg);
    if(sliceHold)grid.parentNode.appendChild(sliceHold);
  }
  sliceTurn(grid,snap,now,cols,rows,sliceAxis,0,bg);
  sliceIx=sliceN>1?1:0;
  if(sliceIx===0){sliceDrop();sliceAxis=sliceAxis==='row'?'col':'row';}
}

/* Four seconds on: the next slice goes over and leaves the layer. When
   the last one has gone the sheet is wholly the new page, and the next
   cycle turns the other way - rows, then pages, then rows. */
function slicePeel(grid){
  var now=cubeSnapOf(grid);
  if(!sameSheet(now,sliceSnap)){sliceDrop();return;}
  var k=sliceIx, bg=cubeGround(grid);
  /* Built before the band is taken away, so the live slice underneath is
     never on screen uncovered - both happen in the one task, with no
     paint in between. */
  sliceTurn(grid,sliceSnap,now,sliceCols,sliceRows,sliceAxis,k,bg);
  var band=sliceHold&&sliceHold.querySelector('[data-row="'+k+'"]');
  if(band&&band.parentNode)band.parentNode.removeChild(band);
  sliceIx++;
  if(sliceIx>=sliceN){
    sliceDrop();
    sliceAxis=sliceAxis==='row'?'col':'row';
  }
}

function cubeClear(grid){
  var host=grid&&grid.parentNode;
  if(!host)return;
  [].forEach.call(host.querySelectorAll('.cz-stage'),function(s){
    s.parentNode.removeChild(s);});
  /* the holdover's geometry is only good for the sheet it was measured
     on, so a re-render ends the cycle rather than carrying it over */
  sliceHold=null;sliceSnap=null;sliceIx=0;
  if(grid)grid.style.minHeight='';
}

/* ============================================================
   Hook the engine's paint points. Wrapping means the shell
   repaints exactly when the app does - no interval, nothing to
   fall out of step with, and nothing to run while the tab sleeps.
   ============================================================ */
var painting=false;
function repaint(){
  if(painting)return;
  painting=true;
  try{watchTrade();}catch(e){}
  try{paintNav();paintTop();paintRail();paintSpine();bookEdges();paintChips();
      paintSelects();bookPeek();}
  catch(e){ if(window.console)console.warn('onyx:',e); }
  painting=false;
  /* AFTER, and this order is the whole of it. */
  try{watchTop();}catch(e){}
  try{keyGuard();}catch(e){}
  try{previewDots();}catch(e){}
  try{artFit();}catch(e){}
  /* ---- and the loan is handed back BEFORE the next borrower looks ----
     Both routes borrow DB.per and both remember what they found. Run
     the other way round, Overview's fit reached the sheet first on the
     way out of the binder, read the twenty-four the binder had lent
     itself, and wrote it down as the reader's own page size - which
     the binder would then hand back on the next exit and keep
     for good. Giving it up first means what Overview finds is always
     the reader's. */
  try{bookRoom();}catch(e){}
  try{bookPer();}catch(e){}
  try{ozFit();}catch(e){}
  try{paintReturn();}catch(e){}
  try{paintFloat();}catch(e){}
  try{binderFit();}catch(e){}
  try{railFit();}catch(e){}
  try{skinSettings();}catch(e){}
  try{tradeSkin();}catch(e){}
  try{paintThemeColor();}catch(e){}
}

/* ---- fit the preview to what is actually left ----
   The engine's fit measures down from the sheet's own top edge, which is
   the right thing to measure - but on Overview that edge only lands where
   it belongs once the three summary cards above it have been drawn. Asked
   before that, it is told the sheet starts at the top of the window, so it
   hands back a page sized for 240 pixels that do not exist and the second
   row goes under the fold.

   So it is asked afterwards. autoLayout answers false when nothing has
   changed, which is what stops this and the repaint it triggers from
   chasing each other.

   AND THE PAGE SIZE DOES NOT APPLY HERE. "30 a page" is an instruction
   about how much binder you want in front of you, and on Digital Binder
   the engine is right to obey it over the window - you asked for thirty,
   you can scroll for thirty. But this is a preview: thirty cards at a
   readable size need 1,170px of a 900px window, so obeying it here means
   the thing you came to look at is cut in half. Auto, always, on this
   route; your setting is untouched and comes back the moment you open
   Digital Binder.
   ============================================================ */
var fitting=false, ozPer=null;

function ozFit(){
  if(fitting)return;
  if(!ask(function(){return ROUTE==='menu';},false))return;
  var g=D.getElementById('page');
  if(!g||!g.offsetParent)return;        /* not on screen: nothing to fit to */
  fitting=true;
  try{
    ask(function(){
      /* Borrow the page size rather than overrule it. An earlier version
         applied a layout of its own on top of the engine's and the two
         fought: renderBinder's settle loop calls autoLayout again, which
         re-reads DB.per and puts the old layout straight back.

         Nought is Auto, and Auto is what a preview wants - the window
         decides, not a count you set for working in the binder. Two rows
         come from the engine's own Auto branch; the build relaxes the one
         guard that was stopping it, so every pass through the settle loop
         reaches the same answer and nothing has to be corrected after. */
      if(ozPer===null)ozPer=(+DB.per||0);
      /* ---- one row, because the page has to end ----
         Auto gave the preview two rows and the Overview ran a couple
         of hundred pixels past the bottom of the window, so the
         panels beside it - the ones with the numbers on - were below
         the fold on the page whose whole job is the summary.

         A preview is a glance, not a browse. One row says exactly as
         much as two and gives the height back to the thing it is
         previewing FOR.

         Nought stays nought here. Asking for a count instead drove the
         engine's OWN column sum - it re-derives the columns from the
         page size - and eight across became four enormous cards. The
         row count belongs where the layout is decided, so the build
         sets it there, and Auto up here now means one row. */
      DB.per=0;
      if(autoLayout(false))renderBinder();
    },null);
  }finally{fitting=false;}
}

/* ---- the summary row settles AFTER the cards are measured ----
   ozFit runs at the end of a repaint, and the row above it is still
   moving at that point: art loads, the showcase swaps to a card with a
   shorter name, the rings change page. Each of those changes the row's
   height by a few pixels, and every pixel it gives back is two of card
   height going spare at the foot of the page. Watching the row costs one
   observer and keeps the case against the bottom of the window.

   Height only - a width change means the window resized, which the
   engine already answers. And it cannot feed itself: re-fitting changes
   the binder, which is below the row and cannot push it. */
var topRO=null, topEl=null, topH=0, topTimer=null;
/* ---- the card is measured against the row it lands in ----
   Three cells in a row are as tall as the tallest of them, and which
   one that is changes with the width: at 1960 it is the card, at 1340
   the portfolio, because its rarity list wraps to a second line there.
   A fixed width cannot be card-shaped in both, and when the box is
   taller than a card `cover` takes the difference off the SIDES, which
   is where the artwork is.

   So the width is read off the finished row. Clear it, let the clamp
   decide, measure what the row actually came to, and widen the card to
   match if it is short. That converges in one pass and cannot oscillate:
   after widening, the height the card itself asks for is exactly the
   height already there (h x 0.686 x 1.458 = h), so the row does not move
   and the observer does not fire again. */
var ART_R=0.6859, ART_PAD=7;
function artFit(){
  var p=D.getElementById("oz-pulse");if(!p)return;
  if(!window.matchMedia||!matchMedia("(min-width:980px)").matches){
    p.style.removeProperty("--oz-art-w");return;}
  var ar=p.querySelector(".oz-face .ar");
  if(!ar){p.style.removeProperty("--oz-art-w");return;}
  p.style.removeProperty("--oz-art-w");
  var pw=p.getBoundingClientRect().width;
  if(!pw)return;
  /* Settle it, do not predict it. One pass is not enough because the
     text column's width is the card's leftover, so widening the card
     can push a line of text onto a second row and make the row taller
     than the figure the width was computed from. Each pass recomputes
     from the row as it actually stands, which converges in two or
     three - the card can never ask for more height than it is given
     (h x 0.686 x 1.458 = h), so the row only moves when the TEXT moves,
     and text that has already wrapped does not wrap again. */
  var need=0;
  /* The mat counts twice. object-fit:contain shows the whole card,
     borders included, which it can only do without a band down one side
     if the box INSIDE the padding is card-shaped - so the padding is
     added back after the ratio, not before it. */
  var want=function(h){
    var n=Math.round((h-2*ART_PAD)*ART_R)+2*ART_PAD;
    return n>pw*0.42?Math.round(pw*0.42):n;};

  /* ---- settle DOWNWARD, never up ----
     Three free passes climbed. Each one widened the card, the text
     column is the card's leftover so it narrowed, a line wrapped, the
     row got taller - and the next pass read that taller row and widened
     the card again. 249 became 268 in three steps and stopped only when
     it hit the ceiling.

     So the first answer stands unless the second is SMALLER. Erring
     small with object-fit:contain costs a few pixels of ground above
     and below the card, which is a mat; erring large costs the binder
     its height. The first is a detail, the second is the layout. */
  var first=want(p.getBoundingClientRect().height);
  if(!first)return;
  p.style.setProperty("--oz-art-w",first+"px");
  var second=want(p.getBoundingClientRect().height);
  need=(second&&second<first-1)?second:first;
  if(need>0)p.style.setProperty("--oz-art-w",need+"px");
}

function watchTop(){
  var box=D.getElementById('oz-top');
  if(!box||typeof ResizeObserver!=='function')return;
  if(box===topEl)return;
  if(topRO)topRO.disconnect();
  topEl=box;topH=Math.round(box.getBoundingClientRect().height);
  topRO=new ResizeObserver(function(){
    var h=Math.round(box.getBoundingClientRect().height);
    if(h===topH)return;
    topH=h;
    if(topTimer)clearTimeout(topTimer);
    topTimer=setTimeout(function(){topTimer=null;try{artFit();}catch(e){}ozFit();},90);
  });
  topRO.observe(box);
}

/* Leaving Overview hands the binder back to the reader's own page size. */

/* On a 1440x900 laptop the window is about 820 tall once the browser has
   taken its share, and the rail's four panels come to more than that. The
   binder fits; the rail is what pushes the page past the fold, so the whole
   thing scrolls by a few pixels and the preview stops being a preview.

   The rail is the secondary column, so it is the one that gives: it takes
   the height that is there and scrolls inside itself, with a thin bar to
   show there is more. Only when it would otherwise overflow, only on the
   Overview, and only while the rail is beside the binder - stacked under it
   on a narrow window the rail IS the page, and scrolling it separately
   would be absurd. */
function railFit(){
  var rail=D.getElementById('oz-rail');
  if(!rail)return;
  rail.style.maxHeight='';rail.style.overflowY='';
  if(!ask(function(){return ROUTE==='menu';},false))return;
  if(window.innerWidth<1360)return;
  var t=rail.getBoundingClientRect().top;
  /* The page is as tall as the rail PLUS whatever the shell keeps below it.
     Measuring only the rail said it fitted while the page still scrolled by
     the height of that padding. */
  var sh=D.querySelector('.shell');
  var pad=sh?(parseFloat(window.getComputedStyle(sh).paddingBottom)||0):0;
  var room=window.innerHeight-t-pad;
  if(room>200&&rail.getBoundingClientRect().height>room+1){
    rail.style.maxHeight=Math.round(room)+'px';
    rail.style.overflowY='auto';
  }
}
/* ---- and the case fills what Digital Binder gave it ----
   What ozFit does for Overview, in the other direction. Landing here
   the summary row and the rail have just been taken away - some five
   hundred pixels of case that were not there a moment ago - and the
   engine will happily refit for them, but only if it is asked after
   they have actually gone.

   showSection hands over before the repaint that hides them, so asking
   there sized the sheet to the page being left: one row, and a third of
   the window empty under it. Asked at the END of the repaint it sees
   the window it has. autoLayout answers false once nothing has changed,
   which is what stops this and the repaint it triggers from chasing
   each other. */
/* ============================================================
   DIGITAL BINDER IS A BOOK, AND ONLY A BOOK

   Three views and two display modes is a file browser's answer. A
   binder has one view - the open spread - and the Sets board and the
   Cores board are a different question about the same cards, asked
   from the Overview. So in here they are gone, the list is gone, and
   the window is given over to the sheet: brand bar, tabs and rail all
   stand down, which is a hundred and ten pixels and most of a row of
   cards.

   And the facing pages are not optional while you are in here. They
   are what makes a page a page: a leaf has to have a side it leaves
   and a side it lands on, and a single column has neither. The
   reader's own setting is borrowed for the visit and handed back
   untouched on the way out - savePrefs below writes theirs, never
   this one, so a theme change made in the binder cannot carry the
   loan to disk.
   ============================================================ */
var bkSpread=null;

function bookRoom(){
  var inB=ask(function(){return ROUTE==='binder';},false);
  if(!inB){
    if(bkSpread!==null){
      var was=bkSpread;bkSpread=null;
      ask(function(){DB.spread=was;},null);
    }
    return;
  }
  if(bkSpread===null)bkSpread=ask(function(){return !!DB.spread;},false);

  /* One click each, and only while the control is on the wrong answer.
     The engine's own buttons rather than its variables: they carry the
     re-render, the saved preference and the pressed state with them,
     and three lines here cannot drift from three handlers there. */
  var vb=D.querySelector('#view-tabs button[data-v="binder"]');
  if(vb&&!vb.classList.contains('on')){vb.click();return;}
  var mg=D.querySelector('#mode-tog button[data-m="grid"]');
  if(mg&&!mg.classList.contains('on')){mg.click();return;}

  /* The facing pages are what makes a page a page - but only where
     there is room for two of them. On a phone the reader's own
     setting stands, and the binder is a sheet of cards. */
  if(bookFits()&&ask(function(){return !DB.spread;},false))
    ask(function(){DB.spread=true;autoLayout(true);renderBinder();},null);
}

/* ---- Auto means the window, and now the window is bigger ----
   Eight across a fixed width decides how WIDE a card is, so taking
   the chrome away gave the sheet height it could not spend: two rows
   of 185 in 595 pixels of room, and 212 of leather under them doing
   nothing. The engine's desktop branch stops at two rows because two
   rows is what fitted when there was a dashboard, a rail and two bars
   above the sheet.

   Auto is a promise that the window decides, so here it is kept: the
   row that fits is measured off the sheet as it actually stands - one
   cell's height, one gap, the gap between the sheet and the foot of
   the window - and handed back as a page size. It cannot chase itself
   because the thing it measures does not move when the answer changes:
   the card's size comes from the WIDTH, and the sheet is anchored at
   the top, so adding a row makes the sheet taller without making the
   room any smaller.

   A page size the reader chose is not Auto and is left alone, and the
   moment they choose one in here the loan is dropped. Nothing of this
   reaches the disk - savePrefs below writes their nought, never this
   count - so a theme change made in the binder cannot save a page
   size they never picked. */
var bkOn=false, bkWant=0;

function bookPer(){
  var inB=ask(function(){return ROUTE==='binder';},false);
  var cur=ask(function(){return (+DB.per||0);},0);
  if(!inB){
    if(bkOn){
      bkOn=false;bkWant=0;
      var gg=D.getElementById('page');
      if(gg&&gg.style.rowGap)gg.style.rowGap='';
      if(gg&&gg.style.maxWidth){
        gg.style.maxWidth='';gg.style.marginLeft='';gg.style.marginRight='';
      }
      ask(function(){DB.per=0;},null);
    }
    return;
  }
  /* ---- and "somebody reset it" is not "somebody chose one" ----
     ozUnfit hands the reader's own page size back on the way out of
     Overview, and it fires once on the first repaint AFTER the binder
     has opened - so the loan had barely been taken out before the
     value under it changed, and a check that read any change as the
     reader picking a count dropped the loan on arrival every time and
     left the twenty-four it had already written sitting in prefs. A
     nought is that hand-back, or the reader clearing it; either way
     Auto is still Auto and the loan stands. Only a real count, and
     only one this did not write, is them choosing. */
  /* And not while Overview is still holding it. Overview parks DB.per
     at nought for its preview and gives it back on the route change;
     a repaint already in flight when the binder opens would otherwise
     read that nought as Auto and lend against a page size the reader
     had chosen. */
  if(!bkOn){ if(cur!==0||ozPer!==null)return; bkOn=true;bkWant=0; }
  else if(cur!==0&&cur!==bkWant){ bkOn=false;bkWant=0;return; }

  var g=D.getElementById('page');
  if(!g||!g.offsetParent)return;
  if(g.classList.contains('rows')||g.classList.contains('sets'))return;
  var kids=[].filter.call(g.children,function(n){
    return !n.classList.contains('cap-probe');});
  if(!kids.length)return;
  var cs=getComputedStyle(g);
  var cols=cs.gridTemplateColumns.split(' ').filter(Boolean).length;
  if(!cols)return;
  /* the COLUMN gap, which nothing here writes - the row gap below is
     this function's own output on a narrow window, and measuring it
     would be measuring its own last answer. */
  var gap=parseFloat(cs.columnGap||cs.rowGap||cs.gap)||0;
  /* Measure the card as it would be with the sheet at full width. The
     narrowing below is this function's own last answer, and deciding
     the next one from it is how a fit chases itself: shrink to buy a
     row, measure the shrunken card, find room for another, shrink
     again. Cleared first, the number it reads is a property of the
     WINDOW, which does not move when the answer does. */
  if(g.style.maxWidth){
    g.style.maxWidth='';g.style.marginLeft='';g.style.marginRight='';
  }
  var cell=kids[0].getBoundingClientRect().height;
  if(cell<60)return;

  /* ---- and what is below the sheet is the pager, not the leather ----
     This used to measure from the panel's foot. Both the shell and the
     panel now run to the bottom of the window whatever the sheet is
     doing, so that distance WAS the empty space itself - and handing
     it back as "room I must leave free" is circular: the gap under the
     sheet was the reason the sheet could not grow into the gap. The
     emptier it got, the more certain it stayed empty.

     So measure the things that are actually under there. The pager and
     anything beside it have to stay on screen; the leather does not
     need reserving, it IS what is left over. */
  var gr=g.getBoundingClientRect();
  var sh=g.closest('.shell');
  var padB=sh?(parseFloat(getComputedStyle(sh).paddingBottom)||0):0;
  var need=0, sib=g.nextElementSibling, sr;
  while(sib){
    sr=sib.getBoundingClientRect();
    if(sr.height>0&&sr.bottom>gr.bottom)need=Math.max(need,sr.bottom-gr.bottom);
    sib=sib.nextElementSibling;
  }
  var below=Math.max(8,need+padB+10);
  var avail=window.innerHeight-gr.top-below;
  if(avail<120)return;

  var rows=Math.max(1,Math.min(4,Math.floor((avail+gap)/(cell+gap))));

  /* ---- and a row is not lost over a pixel ----
     At 375 the card is a third of the width and comes out 159.8
     tall; four of them with a seven pixel gap want 660.4 and the
     window offers 659.3. One pixel short, so the floor above drops
     to three rows and leaves 166 of leather below the pager - a
     whole card's worth of nothing, on the screen that can least
     afford it.

     So when the leftover is itself more than half a card, the gap
     is asked to give way: shrink it to whatever makes the next row
     fit and take the row, unless that would press the rows closer
     than four pixels, which is tighter than a sheet of pockets
     should ever be. The gap is written on the sheet rather than
     the stylesheet so the desktop, where nothing is left over,
     never sees it. */
  var tight=0;
  var left=avail-(rows*cell+(rows-1)*gap);
  if(rows<4&&left>cell*0.5){
    var g2=(avail-(rows+1)*cell)/rows;
    if(g2>=4){rows++;tight=Math.min(gap,Math.floor(g2*10)/10);}
  }
  if(tight)g.style.rowGap=tight+'px';
  else if(g.style.rowGap)g.style.rowGap='';

  /* ---- and the last row is bought from the card, not lost ----
     Eight across is a width rule, so the card's HEIGHT is whatever
     that leaves - and at most window sizes it leaves a row's worth of
     leather under the sheet that nothing can use. Two rows of 236 in
     700 pixels wastes a third of the case.

     A card a tenth narrower is not a card anyone notices. A whole row
     of eight missing from the page is the first thing they notice, so
     the card gives way: the sheet is narrowed to exactly the width
     that makes the next row fit, and centred, which turns the dead
     strip at the foot into eight more cards. Not past four fifths -
     below that they stop being cards you can read across a table. */
  if(rows<4){
    var more=rows+1;
    var each=(avail-(more-1)*gap)/more;
    var f=each/cell;
    if(f>=.8&&f<1){
      rows=more;
      g.style.maxWidth=Math.floor(f*1000)/10+'%';
      g.style.marginLeft='auto';g.style.marginRight='auto';
      if(g.style.rowGap)g.style.rowGap='';
    }
  }

  var want=cols*rows;
  if(want===bkWant&&cur===want)return;
  bkWant=want;
  ask(function(){DB.per=want;autoLayout(true);renderBinder();},null);
}

/* ---- the one control the full screen keeps ----
   Everything else that was up there is a place you can get to from the
   Overview. This is how you get back to the Overview, so it cannot be
   one of the things the binder took away. It floats over the leather
   at the top left, where back has lived since the first browser. */
function buildReturn(){
  var b=D.getElementById('oz-ret');
  if(b)return b;
  b=el('button','oz-ret',svg(ICON.back)+'<span>Return to menu</span>');
  b.id='oz-ret';b.type='button';
  b.setAttribute('aria-label','Return to the Overview');
  b.onclick=function(){ ask(function(){goRoute('menu');},null); };
  D.body.appendChild(b);
  return b;
}
function paintReturn(){
  var b=buildReturn();
  b.hidden=!ask(function(){return ROUTE==='binder';},false);
}

/* ---- the menu, once you are inside something ----
   The tab bar is a good way to CHOOSE where to go and a poor way to
   be somewhere: it is a sticky row across the top, it costs about
   sixty pixels of every screen below it, and the binder already hides
   it outright for exactly that reason - which then left the binder
   with no way between places at all except back out to the Overview
   and in again.

   So the row is gone everywhere, the Overview included, and this
   rail is the only menu. It floats at the left edge, which is the
   cheapest of the three placements that were drawn: a bottom dock
   would land on the pager that lives bottom-centre, and a top pill
   would land on the filter row, already the busiest part of the
   binder. The left edge is the only one of the three that is free.

   Shut it is icons at about half strength; pointed at it comes up
   solid and opens out to all seven names at once. Hover does not
   exist on a phone, so below 760 the same markup lies down as a
   solid dock along the bottom - see the stylesheet. */
function buildFloat(){
  var n=D.getElementById('oz-fm');
  if(n)return n;
  n=el('nav','oz-fm');n.id='oz-fm';
  n.setAttribute('aria-label','Sections');
  TABS.forEach(function(t,i){
    var b=el('button','oz-fm-b',svg(t[2])+'<span>'+esc(t[1])+'</span>');
    b.type='button';b.dataset.route=t[0];
    /* The name is a tooltip drawn by the stylesheet, so it is not the
       button's accessible name - that has to be said outright. */
    b.setAttribute('aria-label',t[1]);
    b.onclick=function(){
      if(ask(function(){return ROUTE===t[0];},false))return;
      /* Same as the tab bar: the binder is entered through the board
         swinging over, not by swapping the view underneath. */
      if(t[0]==='binder')return bookGo(null);
      ask(function(){goRoute(t[0]);},null);};
    n.appendChild(b);
    /* Overview is the way back, so it is set apart from the five
       places you can be. */
    if(i===0)n.appendChild(el('hr','oz-fm-sep'));
  });
  D.body.appendChild(n);
  return n;
}
function paintFloat(){
  var n=buildFloat();
  var r=ask(function(){return ROUTE;},'menu');
  /* It is the only menu there is, so it is up everywhere - the
     Overview included, where it used to stand down for the tab row.
     One menu in two shapes is two menus. */
  n.hidden=false;
  [].forEach.call(n.children,function(b){
    if(!b.dataset||!b.dataset.route)return;
    if(b.dataset.route===r)b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
}

var bFitting=false;
function binderFit(){
  if(bFitting||fitting)return;
  if(!ask(function(){return ROUTE==='binder';},false))return;
  var g=D.getElementById('page');
  if(!g||!g.offsetParent)return;
  bFitting=true;
  try{ ask(function(){ if(autoLayout(false))renderBinder(); },null); }
  finally{ bFitting=false; }
}

function ozUnfit(){
  if(fitting||ozPer===null)return;
  fitting=true;
  try{
    ask(function(){
      DB.per=ozPer; ozPer=null;
      if(autoLayout(false))renderBinder();
    },null);
  }finally{fitting=false;}
}

/* ---- and the borrowed value never reaches the disk ----
   While Overview holds DB.per at nought, anything that saves preferences -
   changing the theme, the density, the spread - would write that nought
   down as the reader's choice and their page size would be gone for good.
   So the saved value is always the one they set. */
function hookPrefs(){
  try{
    var f=savePrefs;
    if(typeof f!=='function')return;
    savePrefs=function(){
      if(ozPer===null&&bkSpread===null&&!bkOn)return f.apply(this,arguments);
      var tp=DB.per, ts=DB.spread;
      if(ozPer!==null)DB.per=ozPer;
      /* Only the loaned count is swapped back for the nought that
         stands behind it. Choosing a page size from the overflow menu
         inside the binder writes DB.per and saves in the same breath -
         substituting there wrote a nought over the number they had
         just picked, and the setting would not stick. */
      else if(bkOn&&DB.per===bkWant)DB.per=0;
      if(bkSpread!==null)DB.spread=bkSpread;
      try{ return f.apply(this,arguments); }
      finally{ DB.per=tp; DB.spread=ts; }
    };
  }catch(e){}
}

function hook(get,set){
  try{
    var f=get();
    if(typeof f!=='function')return;
    set(function(){
      var r=f.apply(this,arguments);
      if(!painting)setTimeout(repaint,0);
      return r;
    });
  }catch(e){}
}

/* ---- renderBinder, wrapped for the turn ----
   The snapshot has to be taken before the grid is emptied and the
   turn built after it has refilled AND settled, and renderBinder
   calls itself while it settles. So the depth is counted: the
   snapshot is taken on the way in at depth 0 and the turn played on
   the way out at depth 0, and the re-entries in between are left
   alone. */
function hookRender(){
  try{
    var f=renderBinder;
    if(typeof f!=='function')return;
    renderBinder=function(dir){
      var grid=D.getElementById('page');
      var top=cubeDepth===0;
      if(top){
        cubeSnap=null;cubeDir=dir||null;
        /* In the Digital Binder a render follows a tap, so a render is a
           turn. On the Overview it is not: the fit re-runs as the page
           settles, as the art loads, as the dashboard grows a line - and
           each of those re-renders the sheet. Eighteen of them went
           through in the first second of opening the app, each raising a
           full page turn over the last, which is what 'it bugs on
           opening' looked like. Up there only the preview's own clock
           turns anything; every other render just changes the sheet. */
        if(grid&&cubeOn()&&ask(function(){
             return ROUTE==='binder'||(ROUTE==='menu'&&sliceArm);},false)){
          cubeClear(grid);                 /* nothing left from a fast tap */
          cubeSnap=cubeSnapOf(grid);
        }
      }
      cubeDepth++;
      var r;
      try{ r=f.apply(this,arguments); }
      finally{ cubeDepth--; }
      if(top){
        var snap=cubeSnap;cubeSnap=null;
        if(snap){
          /* A tick of the preview clock turns one row and holds the
             rest; anything else - a tap, a route change, a resize -
             is the sheet changing and turns the way it always has. */
          if(sliceArm)sliceBegin(grid,snap);
          else cubeTurn(grid,cubeDir,snap);
        }
        try{previewDots();}catch(e){}
        if(!painting)setTimeout(repaint,0);
      }
      return r;
    };
  }catch(e){}
}

/* ============================================================
   OVERVIEW IS THE BINDER

   index.html opens on a springboard: a grid of tiles, one per
   section, each with a small preview of what is behind it. That
   is the right front door for an app whose sections are five
   separate places, and it stays in that file.

   This app has a rail. Selling, Buying, Deals, the trade
   calculator and the binder's configuration are all on screen,
   on every route, down the right-hand side - so a grid of tiles
   leading to those same five places is the same list printed
   twice, with the actual collection pushed below both.

   So Overview shows what you came to see: what the collection is
   worth, what the market did, how complete the binder is, and
   then the binder itself. The top nav is how you move; the rail
   is what is going on elsewhere. Digital Binder is the same
   sheet with the summary cards out of the way, for when you are
   working in it rather than looking at it.
   ============================================================ */
function ozHome(){
  /* The springboard is gone on every route, not just this one - it is
     not this app's front door anywhere. */
  var sec=D.getElementById('sec-menu');
  if(sec&&!sec.hidden)sec.hidden=true;

  if(!ask(function(){return ROUTE==='menu';},false)){ozUnfit();return;}

  /* The engine hides the binder on the menu route because the menu used
     to BE the page. It is the page now, so it comes back - along with
     the two controls the engine parks with it. */
  var b=D.querySelector('.binder');   if(b)b.hidden=false;
  var d=D.getElementById('dash');     if(d)d.hidden=true;

  /* Arriving here from a route that had no binder leaves the sheet
     empty, because the engine only fills it when it believes it is
     visible. No direction: the tiles settle in rather than turning. */
  var g=D.getElementById('page');
  if(g&&!g.children.length)ask(function(){renderBinder();},null);
}

function hookShow(){
  try{
    var f=showSection;
    if(typeof f!=='function')return;
    showSection=function(){
      var r=f.apply(this,arguments);
      try{ozHome();}catch(e){}
      if(!painting)setTimeout(repaint,0);
      return r;
    };
  }catch(e){}
}

/* ============================================================
   The trade calculator, as a page
   ============================================================ */

/* How far the beam leans. Capped, because past about eleven degrees a
   lopsided trade and a catastrophic one look the same, and the figure
   under the pan is the thing that tells you which. */
var BAL_MAX=9;
/* Three cards on a dish, and a count for the rest. A fourth would have
   to be narrower than the fan is wide, and what the dish is for is
   showing what is on it at a glance - not holding all of it. */
var DISH_MAX=3;
var FAN_X={1:[0],2:[-21,21],3:[-34,0,34]};
var FAN_R={1:[0],2:[-6,6],  3:[-9,0,9]};

/* What is actually on the scales. The engine's rows are the record -
   each stamped with its card id at the one point where the row and the
   card were both in hand - so the dish shows the cards you put there
   rather than a guess made by matching a printed name back to the pool. */
function tradeRows(side){
  return ask(function(){
    var host=D.getElementById('t-'+side);
    if(!host)return [];
    var out=[];
    [].forEach.call(host.querySelectorAll('.trow[data-oz-id]'),function(r){
      var nm=r.querySelector('.tn');
      out.push({id:r.dataset.ozId,qty:+r.dataset.ozQty||1,
                name:nm?(nm.textContent||'').trim():''});
    });
    return out;
  },[]);
}

/* The dish, loaded. Empty is drawn rather than left blank: a dish with
   nothing on it is a state the page is in, and an unexplained gap where
   artwork sits on the other side reads as a picture that failed. */
function dishLoad(rows){
  if(!rows.length)
    return '<span class="oz-bal-void"><em>empty</em></span>';
  var n=Math.min(rows.length,DISH_MAX),xs=FAN_X[n],rs=FAN_R[n],html='';
  rows.slice(0,n).forEach(function(c,i){
    var src=ask(function(){return CARD_IMG(c.id);},'');
    html+='<span class="oz-bal-cd" style="--x:'+xs[i]+'px;--r:'+rs[i]+
      'deg;z-index:'+(10+i)+'" title="'+esc(c.name)+'">'+
      (src?'<img src="'+esc(src)+'" alt="'+esc(c.name)+'" loading="lazy" '+
        'decoding="async" onerror="this.remove()">':'')+
      (c.qty>1?'<i>\u00d7'+num(c.qty)+'</i>':'')+'</span>';
  });
  var rest=rows.length-n;
  return html+(rest>0?'<span class="oz-bal-plus">+'+num(rest)+'</span>':'');
}

/* One arm: three chains off the beam end, a dish, and what is on it.
   The chains are drawn rather than hinted at with a hairline - at this
   size individual links would be noise, but three lines splaying out to
   the width of the dish is unmistakably a thing hanging from a beam. */
function balArm(side,rows){
  return '<div class="oz-bal-arm '+side+'">'+
    '<svg class="oz-bal-chain" viewBox="0 0 150 108" aria-hidden="true">'+
      '<path class="ln" d="M75 8L15 102M75 8L75 104M75 8L135 102"/>'+
      '<circle class="rg" cx="75" cy="7" r="4.4"/>'+
    '</svg>'+
    /* The rim is a whole ellipse and the bowl is only its front, so
       the cards go BETWEEN them: the back of the rim shows above the
       cards and the bowl covers their feet. A dish drawn as one box
       has to sit either in front of the cards or behind them, and
       either way they are standing on top of a lid. */
    '<svg class="oz-bal-rim" viewBox="0 0 150 36" aria-hidden="true">'+
      '<ellipse cx="75" cy="9" rx="71" ry="8"/></svg>'+
    '<span class="oz-bal-load">'+dishLoad(rows)+'</span>'+
    '<svg class="oz-bal-dish" viewBox="0 0 150 36" aria-hidden="true">'+
      '<path d="M4 9A71 8 0 0 0 146 9L130 30A55 6 0 0 1 20 30Z"/></svg>'+
  '</div>';
}

/* The stand. Drawn, static, and behind everything that moves. A beam
   floating on nothing was the single reason the old one read as a
   diagram of a balance rather than as a balance. */
function balStand(){
  return '<svg class="oz-bal-stand" viewBox="0 0 220 256" '+
    'preserveAspectRatio="xMidYMax meet" aria-hidden="true">'+
    '<defs><linearGradient id="ozBalCol" x1="0" y1="0" x2="1" y2="0">'+
      '<stop class="g0" offset="0"/><stop class="g1" offset=".28"/>'+
      '<stop class="g2" offset=".56"/><stop class="g3" offset="1"/>'+
    '</linearGradient></defs>'+
    '<g class="mt">'+
      '<rect x="98" y="0" width="24" height="10" rx="3"/>'+
      '<path d="M105 8h10l4 182h-18z"/>'+
      '<rect x="92" y="190" width="36" height="9" rx="2"/>'+
      '<rect x="48" y="199" width="124" height="8" rx="2"/>'+
      '<path d="M58 207h104l17 29H41z"/>'+
      '<rect x="30" y="236" width="160" height="12" rx="5"/>'+
    '</g>'+
  '</svg>';
}

function tradeSkin(){
  if(!ask(function(){return ROUTE==='trade';},false)){
    var gone=D.getElementById('oz-bal');if(gone)gone.remove();
    return;
  }
  var tot=D.getElementById('t-tot');
  if(!tot)return;

  /* the labels and the dead button first: the engine rebuilds that strip
     on every change, so whatever was said about it has to be said again */
  try{tradeControls();}catch(e){}

  var st=readTrade()||{give:0,get:0,giveN:0,getN:0};
  var give=+st.give||0, get=+st.get||0;
  var gRows=tradeRows('give'), tRows=tradeRows('get');
  var d=give-get, big=Math.max(give,get,1);
  /* even is a peso either way, not a floating-point coincidence */
  var even=Math.abs(d)<1;
  /* heavier side sinks: giving more leans the LEFT arm down, which is a
     negative rotation. Getting it the other way round is the one bug a
     scale cannot survive. */
  var tilt=even?0:-Math.max(-BAL_MAX,Math.min(BAL_MAX,(d/big)*BAL_MAX));

  var verdict=even?'Even trade'
    :(d>0?'You give '+money(Math.abs(d))+' more'
         :'You get '+money(Math.abs(d))+' more');
  var cls=even?'ok':(d>0?'out':'in');
  var pct=big?Math.abs(d)/big*100:0;
  var nothing=!gRows.length&&!tRows.length;

  var bal=D.getElementById('oz-bal');
  if(!bal){
    bal=el('div','oz-bal');bal.id='oz-bal';
    bal.setAttribute('role','img');
    tot.parentNode.insertBefore(bal,tot);
  }

  /* ---- rebuild only when what it shows has changed ----
     The observer that drives this watches the whole body, so it fires on
     every keystroke in either search box. Replacing the markup each time
     would tear down and rebuild two card images per letter typed, which
     is a flicker on the one element of the page you are looking at. */
  var sig=[give,get,
    gRows.map(function(c){return c.id+'x'+c.qty;}).join(','),
    tRows.map(function(c){return c.id+'x'+c.qty;}).join(',')].join('|');
  if(bal._ozSig===sig&&bal.firstChild)return;
  var first=!bal.firstChild;
  bal._ozSig=sig;

  var cards=function(n){return num(n)+(n===1?' card':' cards');};
  var ICO=even?ICON.check
    :(d>0?'<path d="M8 2.5v9M4.4 8L8 11.6 11.6 8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'
         :'<path d="M8 13.5v-9M4.4 8L8 4.4 11.6 8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>');

  bal.innerHTML=
    '<div class="oz-bal-rig'+(first||stillMotion()?'':' in')+'">'+
      balStand()+
      '<div class="oz-bal-beam">'+
        '<i class="oz-bal-bar"></i>'+
        '<i class="oz-bal-cap l"></i><i class="oz-bal-cap r"></i>'+
        '<span class="oz-bal-piv"></span>'+
        balArm('l',gRows)+balArm('r',tRows)+
      '</div>'+
    '</div>'+
    /* ---- the readout, off the scale ----
       The figures used to ride in the pans, which meant the two numbers
       you are comparing sat at different heights, moved whenever the
       beam did, and had to be read at a slant. They sit still now, in
       the order the page is in: what you give, the answer, what you get. */
    '<div class="oz-bal-foot">'+
      '<div class="oz-bal-read l">'+
        '<span class="k">You give</span>'+
        '<b>'+esc(money(give))+'</b>'+
        '<i>'+esc(cards(st.giveN||0))+'</i></div>'+
      '<div class="oz-bal-call '+cls+(nothing?' idle':'')+'" role="status">'+
        (nothing
          ? '<b>Nothing on the scales</b>'+
            '<i>Put a card on either side. It does not have to be one you own.</i>'
          : '<span class="ic">'+svg(ICO)+'</span>'+
            '<b>'+esc(verdict)+'</b>'+
            '<i>'+(even?'both piles price the same':esc(pct.toFixed(1))+'% apart')+'</i>')+
      '</div>'+
      '<div class="oz-bal-read r">'+
        '<span class="k">You get</span>'+
        '<b>'+esc(money(get))+'</b>'+
        '<i>'+esc(cards(st.getN||0))+'</i></div>'+
    '</div>';

  bal.setAttribute('aria-label','Balance: you give '+money(give)+' in '+
    cards(st.giveN||0)+', you get '+money(get)+' in '+cards(st.getN||0)+'. '+verdict+'.');
  bal.style.setProperty('--tilt',(stillMotion()?0:tilt).toFixed(2)+'deg');

  /* ---- an animation that never runs must not leave a hole ----
     fill-mode:both holds the FIRST frame for as long as the animation
     has not advanced, and it does not advance in a window the compositor
     has parked. Timers keep running when frames do not. */
  var rig=bal.firstChild;
  if(rig&&rig.classList&&rig.classList.contains('in'))
    setTimeout(function(){
      if(rig&&rig.parentNode)rig.classList.remove('in');},760);

  /* The rail shows the same two piles, from the saved copy. That copy was
     only refreshed on a repaint, so the panel beside the page sat at zero
     while the page itself was priced - the same figures, a tap apart,
     disagreeing. watchTrade stops as soon as the two match, which is what
     keeps this from chasing its own repaint. */
  try{watchTrade();}catch(e){}
}

/* ============================================================
   A control should say whether it is a control

   The page arrived with a verdict that looked exactly like a
   button, a button that looked exactly like a verdict, and two
   search boxes with nothing to say they could be typed in.

   Shape carries it now: anything you can press is raised, has a
   hover and goes down when pressed; anything you can only read is
   flat and does none of that. Most of it is in the stylesheet.
   These two need markup the engine does not write.
   ============================================================ */
function tradeControls(){
  ['give','get'].forEach(function(s){
    var q=D.getElementById('t-'+s+'-q');
    if(!q)return;
    /* and the placeholder answers the question the field raises: the
       search is the whole pool, not the part of it you own */
    q.placeholder='Search any card \u2014 you need not own it';
    q.setAttribute('aria-label',
      s==='give'?'Search for a card to give':'Search for a card to get');
    var w=q.parentNode;
    if(w&&w.classList&&!w.classList.contains('oz-field'))w.classList.add('oz-field');
  });
  var tot=D.getElementById('t-tot');
  if(!tot||!tot.parentNode)return;
  var done=tot.querySelector('#t-done');
  var note=D.getElementById('oz-done-note');
  if(done&&done.disabled){
    done.setAttribute('aria-disabled','true');
    if(!note){
      note=el('p','oz-donenote');note.id='oz-done-note';
      note.innerHTML='<b>Trade done is switched off.</b> A row can name '+
        'either region and only one region\u2019s binder is loaded at a '+
        'time, so settling here could write half a trade. Move the copies '+
        'in the binder by hand for now.';
      tot.parentNode.insertBefore(note,tot.nextSibling);
    }
  }else if(note&&note.parentNode)note.parentNode.removeChild(note);
}

/* The engine rebuilds the totals strip on every change to either pile,
   and says nothing when it does. One observer on that node is cheaper
   than polling and exact where a timer would lag a tap. */
function watchTradeTot(){
  if(root.dataset.ozTot)return;
  root.dataset.ozTot='1';
  var t=null;
  new MutationObserver(function(){
    if(t)return;
    t=setTimeout(function(){t=null;try{tradeSkin();}catch(e){}},30);
  }).observe(D.body,{childList:true,subtree:true});
}

/* ============================================================
   Settings: the look of the app
   ============================================================ */
var SCHEMES=[
  ['onyx', 'Cyber Onyx','#22D3EE','#A855F7'],
  ['royal','Royal',     '#A78BFA','#F472B6'],
  ['amber','Amber',     '#FBBF24','#FB923C'],
  ['ice',  'Ice',       '#7DD3FC','#818CF8'],
  ['mono', 'Mono',      '#CBD5E1','#94A3B8']];
var SCHEME_KEY='duelbinder-scheme-v1';

function schemeNow(){
  var s=null;
  try{s=localStorage.getItem(SCHEME_KEY);}catch(e){}
  for(var i=0;i<SCHEMES.length;i++)if(SCHEMES[i][0]===s)return s;
  return 'onyx';
}
function applyScheme(s){
  if(s==='onyx')root.removeAttribute('data-oz-scheme');
  else root.setAttribute('data-oz-scheme',s);
  try{localStorage.setItem(SCHEME_KEY,s);}catch(e){}
}

/* ---- the Look tab ----
   Two jobs, both on the pane the engine has already built: take away
   the one control that does not belong here any more, and add the one
   that does. Done on the finished pane rather than in the engine, so
   index.html keeps its own Settings exactly as it was. */
function skinSettings(){
  if(!ask(function(){return ROUTE==='settings';},false))return;
  var pane=D.querySelector('.set-pane[data-pane="look"]');
  if(!pane)return;

  /* "View as a binder" sent you to a route this app reaches from the
     nav bar at the top of every page. A second door to a room you are
     standing next to. */
  var foot=pane.querySelector('.set-foot');
  if(foot&&foot.querySelector('#set-binder'))foot.remove();

  if(pane.querySelector('#oz-schemes'))return;
  var cur=schemeNow();
  var row=el('div','set-row');
  row.dataset.tab='look';
  row.innerHTML=
    '<div><div class="set-lbl">Colour scheme</div>'+
    '<div class="set-hint">Changes the accents and the ground they sit on. '+
    'Green and red stay as they are everywhere - they mean up and down, '+
    'not decoration.</div></div>'+
    '<div class="oz-swatches" id="oz-schemes" role="group" '+
      'aria-label="Colour scheme">'+
    SCHEMES.map(function(s){
      return '<button type="button" data-s="'+esc(s[0])+'"'+
        (s[0]===cur?' class="on" aria-pressed="true"':' aria-pressed="false"')+
        '><i style="--a:'+esc(s[2])+';--b:'+esc(s[3])+'"></i>'+esc(s[1])+'</button>';
    }).join('')+'</div>';
  row.querySelector('#oz-schemes').addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('button[data-s]');
    if(!b)return;
    applyScheme(b.getAttribute('data-s'));
    [].forEach.call(this.children,function(x){
      var on=x===b;
      x.classList.toggle('on',on);
      x.setAttribute('aria-pressed',String(on));
    });
  });
  /* above Theme, because which world you are in comes before whether
     the lights are on in it */
  if(pane.firstChild)pane.insertBefore(row,pane.firstChild);
  else pane.appendChild(row);
}

/* The pane is built when you walk into Settings, which is not a moment
   this skin is told about. Watching the document for it costs one
   observer and never guesses at a delay. */
function watchSettings(){
  if(root.dataset.ozSet)return;
  root.dataset.ozSet='1';
  var t=null;
  new MutationObserver(function(){
    if(t)return;
    t=setTimeout(function(){t=null;try{skinSettings();}catch(e){}},40);
  }).observe(D.body,{childList:true,subtree:true});
}

/* ---- a book has two pages ----
   Facing pages is a setting in the base app and it is off until you go
   and find it. Here the binder IS a book - the case, the gutter and the
   brass down the fold are all drawn for a spread, and a single sheet in
   that frame is a book with a page missing. So it starts on.

   Once, and by this build's own mark rather than by whether the engine
   has a 'spread' key. That key cannot be read as a decision: savePrefs
   writes every field it has a value for, and binder mode writes a false
   into it on the way out, so a reader who has never seen the switch and
   one who deliberately turned it off look identical from here. A mark of
   our own says exactly what it knows - whether THIS build has introduced
   itself on THIS device - and after that the switch is theirs. */
var SPREAD_MARK='duelbinder-spread-v1';
function spreadDefault(){
  try{
    if(localStorage.getItem(SPREAD_MARK))return;
    localStorage.setItem(SPREAD_MARK,'1');
  }catch(e){ return; }
  ask(function(){ DB.spread=true; savePrefs(); },null);
}

/* ---- and the browser's own chrome follows the app ----
   The meta tag is written once in the engine, in the base app's
   colours. On a phone that strip above the page is part of the app as
   far as anyone looking at it is concerned, and it was a different
   dark from every other dark on the screen. */
function paintThemeColor(){
  var m=D.querySelector('meta[name="theme-color"]');
  if(!m)return;
  var v=getComputedStyle(root).getPropertyValue('--oz-void').trim()||
        getComputedStyle(root).getPropertyValue('--bg').trim();
  if(v&&m.getAttribute('content')!==v)m.setAttribute('content',v);
}

function boot(){
  try{spreadDefault();}catch(e){}
  try{applyScheme(schemeNow());}catch(e){}
  try{watchSettings();}catch(e){}
  try{watchTradeTot();}catch(e){}
  /* Dark is what this skin was drawn for, so it is the default - but
     only where the user has not already said otherwise. Forcing it on
     every load would leave the Light switch in Settings looking broken:
     it would flip, save, and be overruled on the next open. There is a
     full light rendition of these tokens for when they do choose it. */
  ask(function(){
    if(DB.theme!=='light'&&DB.theme!=='dark')DB.theme='dark';
    applyTheme();
  },null);
  /* ---- the paper turn stands down ----
     index.html hinges the sheet at the spine and swings one half
     over. That motion belongs to a binder made of paper and it stays
     in that file; here the sheet is a face of a solid and it turns
     like one. Switching turnable off is how the engine is told there
     is no leaf to build - it is the same switch reduced motion uses,
     so nothing downstream is surprised by the answer.

     The cross-fade it falls back to is cancelled in the stylesheet,
     because two transitions over one page change is one too many. */
  try{ turnable=function(){return false;}; }catch(e){}

  buildBrand();
  hook(function(){return paintDash;},   function(v){paintDash=v;});
  hookRender();
  hookShow();
  hookPrefs();
  hook(function(){return conavPaint;},   function(v){conavPaint=v;});
  /* The browser chrome follows the theme, and nothing else repaints when
     the theme changes - the Look tab flips a class and saves. Without
     this the strip above the page on a phone kept the colour of the
     theme you just left. */
  hook(function(){return applyTheme;},    function(v){applyTheme=v;});
  /* menuPaint built the springboard: six tiles, each with live card art,
     shelf rows, deal rows and a balance beam, rebuilt on every repaint.
     Nothing renders it now, so it is work done for a hidden node. */
  try{ menuPaint=function(){}; }catch(e){}
  ozHome();
  /* The trade panel rewrites its own totals as you add rows, without
     going through any paint point of the engine's. Watching the node is
     the only way the rail hears about it while you are standing in it. */
  try{
    var mo=new MutationObserver(function(){
      clearTimeout(boot._tr);
      boot._tr=setTimeout(function(){try{watchTrade();}catch(e){}},120);
    });
    var pane=D.getElementById('sec-pane');
    if(pane)mo.observe(pane,{childList:true,subtree:true,characterData:true});
  }catch(e){}
  repaint();
  pulseStart();
  /* half a beat behind the showcase, so the two panels are never
     mid-change in the same frame */
  setTimeout(setsStart,Math.round(PULSE_MS/2));
  previewWatch();
  previewPlay();
  /* The curl's stylesheet costs about a tenth of a second to write and
     hand to the engine, once. Built on the first page turn that tenth
     lands on a tap - the single worst moment it could pick. So it is
     written while nothing is being asked of the app, well before
     anybody reaches the binder, and bookTurn's own call to it is only
     there as a guard for the case where they got there first. */
  var warmPaper=function(){try{if(bookFits())paperCSS();}catch(e){}};
  if(window.requestIdleCallback)requestIdleCallback(warmPaper,{timeout:4000});
  else setTimeout(warmPaper,1200);
  addEventListener('resize',function(){clearTimeout(boot._t);
    boot._t=setTimeout(function(){paintSpine();tabEdges();},160);});
}

if(D.readyState==='complete'||D.readyState==='interactive')setTimeout(boot,0);
else addEventListener('DOMContentLoaded',function(){setTimeout(boot,0);});
})();

