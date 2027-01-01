#!/usr/bin/env node
/* ============================================================
   src/build.js — build the shipped index.html

   The binder is one file on purpose, and the card data inside it
   is ~1.5 MB. The DuelBinder look must not mean a second
   hand-maintained copy of that: the two would drift the first
   time a set was harvested into one and not the other.

   So the shipped page is GENERATED. It is src/binder.html, byte
   for byte, with two things added:

     - src/skin/cyber-onyx.css   before </head>
     - src/skin/cyber-onyx.js    before the end of the engine

   plus a handful of surgical patches to the engine itself, each
   of which is checked to match exactly once before it is applied.

   The engine, the markup and the data are otherwise untouched,
   which is why every function, every route and every price in
   the shipped file behaves exactly as it does in the source.

       node src/build.js

   Run it after any harvest and after any change to the engine or
   the skin. The harvest scripts in tools/ write src/binder.html,
   never index.html: anything written to the output is thrown away
   by the next build.
   ============================================================ */
'use strict';
const fs=require('fs'), path=require('path');

const ROOT=path.resolve(__dirname,'..');
const SRC =path.join(ROOT,'src','binder.html');
const OUT =path.join(ROOT,'index.html');
const CSS =path.join(__dirname,'skin','cyber-onyx.css');
const JS  =path.join(__dirname,'skin','cyber-onyx.js');

function die(m){console.error('build: '+m);process.exit(1);}

for(const f of [SRC,CSS,JS]) if(!fs.existsSync(f)) die('missing '+path.relative(ROOT,f));

let html=fs.readFileSync(SRC,'utf8');
const css =fs.readFileSync(CSS,'utf8');
const js  =fs.readFileSync(JS ,'utf8');

/* An unbalanced comment does not fail loudly - the browser swallows the
   prose AND the declaration after it, and the page quietly loses a rule.
   That is exactly how the summary row lost its height and blew out to
   423px, twice. Count the delimiters before shipping. */
{
  let depth=0,line=1,bad=0;
  for(let i=0;i<css.length-1;i++){
    if(css[i]==='\n'){line++;continue;}
    if(css[i]==='/'&&css[i+1]==='*'){ if(depth&&!bad)bad=line; depth=1;i++; }
    else if(css[i]==='*'&&css[i+1]==='/'){ if(!depth&&!bad)bad=line; depth=0;i++; }
  }
  if(depth) die('cyber-onyx.css: a comment is never closed');
  if(bad)   die('cyber-onyx.css: stray or nested comment delimiter near line '+bad);
}

/* Refuse to work on a file that has already been built from, rather
   than layering a second skin on top of the first. */
if(html.indexOf('data-skin')>=0 && html.indexOf('oz-brand')>=0)
  die('src/binder.html already carries the skin - build from a clean source');

/* ---- where things actually go ----
   The app builds a whole second HTML page inside a template string -
   the selling list you can save and send - and that string carries its
   own </head> and </body>. lastIndexOf finds THOSE. So the stylesheet
   goes before the FIRST </head>, which is the document's own, and it is
   checked to be above the first <script>. */
const head=html.indexOf('</head>');
if(head<0) die('no </head> in src/binder.html');
if(head>html.indexOf('<script')) die('first </head> is below the first <script>');

/* ---- and the shell goes INSIDE the engine ----
   The engine is one closure that exports nothing: a separate <script>
   tag cannot see DB, goRoute, peso or anything else, so every panel
   would quietly fall back. Appending the shell just before the closure
   ends puts it in that scope, where the real values are. */
const TAIL='\n})();\n</scr'+'ipt>';
const tail=html.lastIndexOf(TAIL);
if(tail<0) die('could not find the end of the engine closure');
if(tail<head) die('engine closure ends above </head> - wrong file?');

/* ---- the title and the wordmark, so the tab says which one it is ---- */
/* ---- the preview is allowed a second row ----
   The engine already knows a binder page is two rows and will buy the
   second by taking a few pixels off the card. It stops at three quarters
   of the full width, and that is the right call on the page where you
   work in the binder: past that the card really is smaller and the row is
   not worth it.

   On Overview it is the wrong call. Nothing there is being worked on - it
   is a binder being looked at, and one row of eight is a shelf, not a
   binder. So the guard stands everywhere except that route.

   Patched here rather than fought at runtime: the skin tried applying a
   layout of its own over the engine's and the two took turns undoing each
   other, because renderBinder re-runs autoLayout on the way out. Changing
   the answer at its source means every pass agrees. */
/* Patch 5 - the preview sizes its card from the height it HAS.

   The block below (`tall` and the guard that follows) works out how big a
   card can be if the available HEIGHT is divided into two rows. The engine
   only consults it when two rows would not otherwise fit - a rescue for a
   short window. Everywhere else it takes eight columns and lets the WIDTH
   set the card, which is right for a binder you are reading: eight across
   is what a binder page is.

   On the preview it is wrong. Eight across at 1382 is a 115px card with a
   hundred pixels of nothing underneath it, because nothing claims the
   height the summary row gave back. So the preview always consults that
   block, and the fill-the-case code already in the guard turns the
   height-derived card width into a column count - fewer, larger cards that
   reach the bottom of the case. The binder route is untouched. */
/* ---- the preview owns the layout only where there IS a spread ----
   Below 920 the engine draws a phone list, and the preview has no
   business in that path: left ungated, the height-derived branch sized
   a card off a scrolling page, came back wider than the screen, and
   turned the preview into one column of list rows. The route alone is
   not the condition - the route AND a window wide enough for a sheet
   is. */
const WIDE='(document.documentElement.getAttribute("data-route")==="menu"&&window.matchMedia&&matchMedia("(min-width:920px)").matches)';

const ROWGATE='      if(rows<CARD_ROWS_DESKTOP&&avail>240){';
if(!html.includes(ROWGATE))die('the two-row rescue gate moved');
html=html.replace(ROWGATE,
  '      if((rows<CARD_ROWS_DESKTOP||'+WIDE+
  ')&&avail>240){');

const GUARD='if(tall>=CARD_MIN_W&&tall>=wide*0.75)return {c:cols,r:CARD_ROWS_DESKTOP,w:tall,spread:true};';
/* And the floor comes down with it. 108px is where a card stops being
   readable in the hand; on a preview you are looking at the sheet, not
   reading the text, and the difference between one row and two was coming
   down to a pixel either side of that number depending on how tall the
   summary row happened to be that day. 92 gives it room to be decided by
   the window rather than by a rounding. */
/* And the preview fills the case - in ONE row.

   Two rows ran the Overview two hundred pixels past the foot of the
   window, which put the panels with the numbers on below the fold of
   the page whose entire job is the summary. A preview is a glance,
   not a browse: one row says as much as two and gives the height back
   to what it is a preview FOR. Only up there - the binder itself
   still opens on two.


   Eight across is the binder's rule and a good one: the answer stops
   moving, and a sheet that re-columns itself every time the dashboard
   grows a line is unreadable. But the preview is not a binder page you
   work in - it is the panel at the bottom of the Overview, and leaving
   it eight across after the card has been trimmed to buy a second row
   left five hundred pixels of empty case either side of the sheet.

   Up there, then: the height budget decides how big a card is, and the
   width decides how many of them. Rounded down to an even number, since
   the sheet is a spread and an odd column count gives one page more
   pockets than the other. */
const GUARD_NEW='var ozPrev='+WIDE+';'+
  'if(tall>=(ozPrev?92:CARD_MIN_W)&&(tall>=wide*0.75||ozPrev)){'+
  '  var ozC=cols, ozWid=tall;'+   /* tall is a const in the engine */
  '  if(ozPrev){'+
  '    var ozF=Math.floor((W+gap)/(tall+gap));'+
  '    if(ozF>10)ozF=10;'+
  /* Round the column count UP to even and let the CARD give way, not
     the fill. Rounding down threw away a whole column: nine fitted, so
     eight were drawn, and the 390 pixels the ninth would have used
     became margin - the exact thing this is here to stop. A card four
     pixels narrower is not a card anyone notices; 140px of empty case
     either side is the first thing they notice. */
  '    if(ozF>=2){'+
  '      if(ozF%2)ozF++;'+
  '      var ozW=Math.min(tall,(W-(ozF-1)*gap)/ozF);'+
  '      if(ozW<92&&ozF>2){ozF-=2;ozW=Math.min(tall,(W-(ozF-1)*gap)/ozF);}'+
  '      if(ozF>=2&&ozW>=92){ozC=ozF;ozWid=ozW;}'+
  '    }'+
  '  }'+
  '  return {c:ozC,r:(ozPrev?1:CARD_ROWS_DESKTOP),w:ozWid,spread:true};'+
  '}';
/* ---- Patch 4: an overlaid caption must not mean a phone ----
   `overlaid` does two jobs in fitLayout: it zeroes the caption's height
   AND it routes to the small-screen layout loop. On the preview only the
   first is wanted - the caption goes on the artwork to buy 56px of card
   height, but a 2000px window is still a desktop and still wants the
   binder's two rows. Without this the preview came out twelve across and
   one down, which is the phone loop answering a desktop question. */
{
  const GATE='  if(!overlaid){';
  if(html.split(GATE).length-1!==1) die('overlaid gate not found exactly once in src/binder.html');
  html=html.replace(GATE,
    '  if(!overlaid||'+WIDE+'){');
}

if(html.split(GUARD).length-1!==1) die('two-row guard not found exactly once in src/binder.html');
html=html.replace(GUARD,GUARD_NEW);

/* ---- patch 3: the preview sheet sits snug ----
   When a card is trimmed to buy a second row, the engine hands the
   difference to the gaps, up to three times their normal size. In the
   binder proper that is right: the sheet still reaches both edges and
   wider pockets are what a binder page looks like. On the preview it
   is not - the cards end up islands with a finger of dark between
   them, and the whole point of the panel is the cards. So up there the
   gap may grow by a third and the rest becomes a margin, which the
   sheet is centred in anyway. */
const GAPC='const gx=Math.min(Math.max(gapv,need),gapv*3);';
const GAPC_NEW='const gx=Math.min(Math.max(gapv,need),gapv*('+WIDE+'?2:3));';
if(html.split(GAPC).length-1!==1) die('gap cap not found exactly once in src/binder.html');
html=html.replace(GAPC,GAPC_NEW);


/* ---- the empty binder's advice has to be followable ----
   "Turn off Show owned" is the right thing to say on the page that has
   that switch. Overview hides it, so there the same sentence sends you
   looking for a control that is not on screen. Same advice, with where to
   go to follow it.

   Matched on the plain words and cut at the quote mark, because the
   sentence itself is written with escaped curly quotes and spelling those
   back out here is one backslash away from silently matching nothing. */
const EMPTY_ANCHOR='<b>Nothing marked as owned yet</b>';
{
  const i=html.indexOf(EMPTY_ANCHOR);
  if(i<0) die('empty-binder message not found in src/binder.html');
  if(html.indexOf(EMPTY_ANCHOR,i+1)>=0) die('empty-binder message found more than once');
  const j=i+EMPTY_ANCHOR.length;
  const end=html.indexOf("'",j);
  if(end<0) die('empty-binder message is not a closed string');
  const tail=html.slice(j,end);                 /* the advice, escapes and all */
  html=html.slice(0,j)
    +"'+(document.documentElement.getAttribute(\"data-route\")===\"menu\"?'Open Digital Binder and "
    +tail.replace(/^Turn/,'turn')
    +"':'"+tail+"')+'"
    +html.slice(end);
}

/* ---- patch 6: a trade row says which card it is ----
   The balance on the trade page shows the artwork of what is actually on
   the scales, and the only place that pairing exists is inside the panel's
   own closure. The row it draws carries the name as text and nothing else,
   so the skin would have had to match a printed name back to a card - which
   fails on the first card whose name is punctuated differently in the pool
   than it is on screen. The row is stamped with the id instead, at the one
   point where the row and the card are both in hand. */
{
  const TROW='const unit=tradeUnit(row);';
  if(html.split(TROW).length-1!==1) die('trade row not found exactly once in src/binder.html');
  html=html.replace(TROW, TROW+
    "r.dataset.ozId=row.id;r.dataset.ozQty=row.qty;"+
    "r.dataset.ozVal=(unit==null?'':String(unit*row.qty));");
}

const titleRe=/<title>([\s\S]*?)<\/title>/;
if(!titleRe.test(html)) die('no <title> in src/binder.html');
html=html.replace(titleRe,'<title>DuelBinder \u2014 OCG \u00b7 AE Binder<\/title>');

const mark='\n/* ============================================================\n'+
  '   CYBER ONYX. Added by src/build.js; do not edit this\n'+
  '   file by hand - edit src/skin/* and build again.\n'+
  '   ============================================================ */\n';
const hmark=mark.replace('/*','<!--').replace('*/','-->');

/* recompute: the title replacement shifted everything after it */
const h=html.indexOf('</head>');
const t=html.lastIndexOf(TAIL);

const out=
  html.slice(0,h)+
  hmark+'<style id="oz-skin">\n'+css+'\n</style>\n'+
  html.slice(h,t)+
  '\n'+mark+js+'\n'+
  html.slice(t);

/* ---- checks worth failing on, not warning about ---- */
if(out.length<html.length) die('output shorter than input - refusing to write');
if(out.indexOf('oz-skin')<0) die('the stylesheet did not land');
if(out.indexOf('CYBER ONYX — the second shell')<0) die('the shell did not land');
/* the shell must be above the closure's end, not after it */
if(out.lastIndexOf('CYBER ONYX — the second shell')>out.lastIndexOf(TAIL))
  die('the shell landed outside the engine closure');

fs.writeFileSync(OUT,out);

const mb=n=>(n/1024/1024).toFixed(2)+' MB';
console.log('index.html  '+mb(out.length)+
  '   (engine '+mb(html.length)+' + skin '+((css.length+js.length)/1024).toFixed(0)+' KB)');
