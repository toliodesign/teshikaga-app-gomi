// 使い方: node scripts/build.mjs
// データを検査し、問題がなければ dist/ に公開用のファイルを作ります。
// 問題があると、日本語で内容を表示して止まります（Vercelでは、その版は公開されません）。
import {readFileSync,writeFileSync,mkdirSync,readdirSync,rmSync,copyFileSync,existsSync} from "node:fs";
const WD="日月火水木金土",TIMES=["午前","午後","午前・午後"],err=[],warn=[];
const E=m=>err.push(m),W=m=>warn.push(m);
const rd=f=>readFileSync(f,"utf8").replace(/^\uFEFF/,"");
const rows=f=>rd(f).split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>l.split(",").map(c=>c.trim()));
const p2=n=>String(n).padStart(2,"0");
const okDate=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const dow=(y,m,d)=>new Date(Date.UTC(y,m-1,d)).getUTCDay();
const nums=t=>(t||"").split("・").filter(Boolean).map(Number).sort((a,b)=>a-b);
const months=y=>{const r=[];let [Y,M]=y.start.split("-").map(Number);const [eY,eM]=y.end.split("-").map(Number);
  while(Y*12+M<=eY*12+eM){r.push([Y,M]);if(++M>12){M=1;Y++}}return r};
function calc(y,a,Y,M){const o={o:[],t:null},last=new Date(Date.UTC(Y,M,0)).getUTCDate();
  for(let d=1;d<=last;d++){const s=`${Y}-${p2(M)}-${p2(d)}`;
    if(s<y.start||s>y.end||y.closed.includes(s)||dow(Y,M,d)!==a[3])continue;
    if(Math.ceil(d/7)===3)o.t=d;else o.o.push(d)}return o}
mkdirSync("data",{recursive:true});
const keys=readdirSync("data").filter(f=>f.endsWith("-year.json")).map(f=>f.slice(0,-10)).sort();
if(!keys.length)E("data フォルダに「◯◯-year.json」がありません");
const years=[];
for(const k of keys){
  const L=`【${k}】`;let m;
  try{m=JSON.parse(rd(`data/${k}-year.json`))}catch(e){E(`${L} ${k}-year.json の書き方が正しくありません（カンマ・引用符・かっこを確認してください）`);continue}
  if(!m.name)E(`${L} name（年度の名前）がありません`);
  if(!okDate(m.start)||!okDate(m.end)){E(`${L} start と end は「2027-04-01」の形で書いてください`);continue}
  if(m.start>=m.end)E(`${L} start は end より前の日付にしてください`);
  const closed=m.closed||[];
  closed.forEach(c=>{if(!okDate(c))E(`${L} 休みの日「${c}」は「2027-01-01」の形で書いてください`);else if(c<m.start||c>m.end)E(`${L} 休みの日「${c}」が、年度の期間の外です`)});
  if(!existsSync(`data/${k}-areas.csv`)){E(`${L} ${k}-areas.csv（地区の表）がありません`);continue}
  const r=rows(`data/${k}-areas.csv`);
  if(r[0]?.join(",")!=="地区名,燃やせる曜日,午前午後,資源曜日")E(`${L} 地区の表の1行目は「地区名,燃やせる曜日,午前午後,資源曜日」にしてください`);
  const names=new Set(),areas=[];
  r.slice(1).forEach((c,i)=>{const n=i+2;
    if(c.length!==4){E(`${L} 地区の表 ${n}行目：項目が4つではありません（カンマの数を確認）`);return}
    const [nm,bs,tm,rs]=c,burn=bs.split("・");
    if(!nm)E(`${L} ${n}行目：地区名が空です`);
    if(names.has(nm))E(`${L} ${n}行目：地区名「${nm}」が重複しています`);names.add(nm);
    if(!burn.every(x=>x.length===1&&WD.includes(x))||new Set(burn).size!==burn.length)E(`${L} ${n}行目「${nm}」：燃やせる曜日は「月・木」のように書いてください`);
    if(!TIMES.includes(tm))E(`${L} ${n}行目「${nm}」：午前午後は「午前」「午後」「午前・午後」のどれかにしてください`);
    if(rs.length!==1||!burn.includes(rs))E(`${L} ${n}行目「${nm}」：資源曜日は、燃やせる曜日の中の1つにしてください`);
    areas.push([nm,burn.map(x=>WD.indexOf(x)),tm,WD.indexOf(rs)])});
  if(!areas.length)E(`${L} 地区が1つもありません`);
  const y={key:k,name:m.name,start:m.start,end:m.end,closed,areas};
  // 町のPDFの日付との照合
  const pf=`data/${k}-pdf.csv`;
  if(!existsSync(pf))W(`${L} 町のPDFの日付の表（${k}-pdf.csv）がありません。日付の自動照合は行われません`);
  else{const pr=rows(pf),map=new Map();
    if(pr[0]?.join(",")!=="地区名,年月,第3以外の日付,第3の日付")E(`${L} ${k}-pdf.csv の1行目は「地区名,年月,第3以外の日付,第3の日付」にしてください`);
    pr.slice(1).forEach(c=>{if(!names.has(c[0]))E(`${L} ${k}-pdf.csv の地区名「${c[0]}」が、地区の表にありません`);map.set(c[0]+"|"+c[1],c)});
    let bad=0;
    for(const a of areas)for(const [Y,M] of months(y)){const ym=`${Y}-${p2(M)}`,c=map.get(a[0]+"|"+ym);
      if(!c){E(`${L} ${k}-pdf.csv に「${a[0]} ${ym}」の行がありません`);continue}
      const x=calc(y,[0,0,0,a[3]],Y,M),pO=nums(c[2]),pT=nums(c[3]);
      if(x.o.join()!==pO.join()||(x.t?[x.t]:[]).join()!==pT.join()){bad++;
        E(`${L} 日付が一致しません：${a[0]} ${ym}　町のPDF=[第3以外 ${pO.join("・")} / 第3 ${pT.join("・")||"なし"}]　計算=[第3以外 ${x.o.join("・")} / 第3 ${x.t??"なし"}]`)}}
    if(!bad&&!err.length)console.log(`${L} 町のPDFの日付と、全地区・全月が一致しました`)}
  years.push(y)}
years.sort((a,b)=>a.start<b.start?-1:1);
const diff=[];
years.forEach((y,i)=>{if(i===0)return;const p=years[i-1];
  if(y.start<=p.end)E(`${y.name} の期間が、${p.name} と重なっています`);
  const dn=new Date(Date.parse(p.end+"T00:00:00Z")+864e5).toISOString().slice(0,10);
  if(y.start!==dn)W(`${y.name} の開始日が、${p.name} の終了日の翌日ではありません（空白の期間ができます）`);
  if(y.areas.length!==p.areas.length)W(`地区の数が、${p.name}（${p.areas.length}）と ${y.name}（${y.areas.length}）で違います`);
  const pm=new Map(p.areas.map(a=>[a[0],a])),f=a=>`燃やせる ${a[1].map(x=>WD[x]).join("・")}／${a[2]}／資源 ${WD[a[3]]}`;
  y.areas.forEach(a=>{const o=pm.get(a[0]);if(!o)diff.push(`追加：${a[0]}（${f(a)}）`);else if(f(o)!==f(a))diff.push(`変更：${a[0]}　${f(o)} → ${f(a)}`);pm.delete(a[0])});
  pm.forEach(a=>diff.push(`削除：${a[0]}`))});
const mk=(s,l)=>l.length?`\n${s}\n`+l.map(x=>"  ・"+x).join("\n"):"";
if(warn.length)console.log(mk("【注意】確認してください",warn));
if(diff.length)console.log(mk("【前年との違い】町の資料と合っているか確認してください",diff));
if(err.length){console.error(mk("【エラー】直してください（このままでは公開されません）",err));process.exit(1)}
rmSync("dist",{recursive:true,force:true});mkdirSync("dist");
copyFileSync("src/index.html","dist/index.html");
const built=new Date(Date.now()+9*36e5).toISOString().slice(0,10);
writeFileSync("dist/data.json",JSON.stringify({built,years:years.map(({key,...y})=>y)}));
let h=`<meta charset="utf-8"><title>確認用の一覧表</title><style>body{font:13px sans-serif;margin:12px}table{border-collapse:collapse;margin:12px 0}td,th{border:1px solid #999;padding:3px 6px;white-space:nowrap}th{background:#eee}b{color:#c00}</style><h1>確認用の一覧表（町のPDFと見比べてください）</h1><p>更新日：${built}　細字＝第3以外の日付、<b>赤字</b>＝第3の日付</p>`;
for(const y of years){const ms=months(y);
  h+=`<h2>${y.name}（${y.start}〜${y.end}）　休みの日：${y.closed.join("、")||"なし"}</h2><table><tr><th>地区名<th>燃やせる<th>時間<th>資源曜日${ms.map(([Y,M])=>`<th>${M}月`).join("")}</tr>`;
  for(const a of y.areas)h+=`<tr><td>${a[0]}<td>${a[1].map(x=>WD[x]).join("・")}<td>${a[2]}<td>${WD[a[3]]}`+ms.map(([Y,M])=>{const x=calc(y,a,Y,M);return `<td>${x.o.join("・")}${x.t?` <b>${x.t}</b>`:""}`}).join("")+"</tr>";
  h+="</table>"}
if(diff.length)h+="<h2>前年との違い</h2><ul>"+diff.map(d=>`<li>${d}`).join("")+"</ul>";
writeFileSync("dist/check.html",h);
console.log(`\n完了：${years.map(y=>y.name).join("、")}を dist/ に作りました（確認用の一覧表：dist/check.html）`);
