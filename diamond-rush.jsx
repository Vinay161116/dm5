import { useState, useEffect, useCallback, useRef } from "react";

// ─── CONSTANTS ────────────────────────────────────────────────────────────────
const COLS = 8;
const ROWS = 8;
const GEMS = ["💎","🔴","🟡","🟢","🔵","🟣","🟠"];

const GEM_META = {
  "💎": { color:"#a8d8ff", glow:"#4fc3f7", label:"Crystal" },
  "🔴": { color:"#ff4d6d", glow:"#ff0040", label:"Ruby" },
  "🟡": { color:"#ffd60a", glow:"#ff9900", label:"Topaz" },
  "🟢": { color:"#2dc653", glow:"#00e676", label:"Emerald" },
  "🔵": { color:"#4895ef", glow:"#0066ff", label:"Sapphire" },
  "🟣": { color:"#c084fc", glow:"#9c27b0", label:"Amethyst" },
  "🟠": { color:"#ff8c42", glow:"#ff6600", label:"Amber" },
};

// ─── LEVEL CONFIG ─────────────────────────────────────────────────────────────
function getLevelConfig(level) {
  const tier = Math.floor((level - 1) / 10); // 0..9
  const timeBonus = Math.max(0, (10 - tier) * 5);   // tier 0 → +50s, tier 9 → 0s
  const targetScore = level * 800 + tier * 2000;
  const timeLimit = 60 + timeBonus;
  const gemCount = Math.min(7, 4 + Math.floor(tier / 2)); // 4..7 gems
  const names = [
    "Crystal Cave","Ruby Ridge","Topaz Temple","Emerald Expanse","Sapphire Sea",
    "Amethyst Abyss","Amber Arena","Diamond Den","Gem Galaxy","Inferno Isle",
  ];
  const tierName = names[tier] || "Diamond Den";
  return { level, tier, timeLimit, targetScore, gemCount, tierName };
}

// ─── BOARD UTILS ──────────────────────────────────────────────────────────────
function randomGem(pool) { return pool[Math.floor(Math.random() * pool.length)]; }

function makeBoard(pool) {
  let board;
  let tries = 0;
  do {
    board = Array.from({ length: ROWS }, () =>
      Array.from({ length: COLS }, () => randomGem(pool))
    );
    tries++;
  } while (findMatches(board).length > 0 && tries < 100);
  return board;
}

function findMatches(board) {
  const matched = new Set();
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS - 2; c++)
      if (board[r][c] && board[r][c] === board[r][c+1] && board[r][c] === board[r][c+2])
        [c,c+1,c+2].forEach(x => matched.add(`${r},${x}`));
  for (let c = 0; c < COLS; c++)
    for (let r = 0; r < ROWS - 2; r++)
      if (board[r][c] && board[r][c] === board[r+1][c] && board[r][c] === board[r+2][c])
        [r,r+1,r+2].forEach(x => matched.add(`${x},${c}`));
  return [...matched].map(k => k.split(",").map(Number));
}

function applyGravity(board, pool) {
  const b = board.map(row => [...row]);
  for (let c = 0; c < COLS; c++) {
    let empty = ROWS - 1;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (b[r][c] !== null) { b[empty][c] = b[r][c]; if (empty !== r) b[r][c] = null; empty--; }
    }
    while (empty >= 0) { b[empty][c] = randomGem(pool); empty--; }
  }
  return b;
}

function hasValidMoves(board) {
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (c+1 < COLS) {
        const b = board.map(row=>[...row]); [b[r][c],b[r][c+1]]=[b[r][c+1],b[r][c]];
        if (findMatches(b).length > 0) return true;
      }
      if (r+1 < ROWS) {
        const b = board.map(row=>[...row]); [b[r][c],b[r+1][c]]=[b[r+1][c],b[r][c]];
        if (findMatches(b).length > 0) return true;
      }
    }
  return false;
}

// ─── STORAGE ─────────────────────────────────────────────────────────────────
const KEY = "dr_base_v2";
function loadState() {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; }
}
function saveState(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
}

// ─── FLOATING GEMS (FRONT PAGE) ──────────────────────────────────────────────
const FLOAT_GEMS = Array.from({length: 18}, (_,i) => ({
  id: i,
  gem: GEMS[i % GEMS.length],
  x: Math.random() * 100,
  y: Math.random() * 100,
  size: 18 + Math.random() * 28,
  duration: 6 + Math.random() * 10,
  delay: Math.random() * 8,
  drift: (Math.random() - 0.5) * 60,
}));

// ─── MAIN COMPONENT ──────────────────────────────────────────────────────────
export default function DiamondRush() {
  const [screen, setScreen] = useState("home"); // home | game | levelclear | gameover | levelmap
  const [level, setLevel] = useState(1);
  const [maxLevel, setMaxLevel] = useState(() => loadState().maxLevel || 1);
  const [board, setBoard] = useState(null);
  const [selected, setSelected] = useState(null);
  const [matchCells, setMatchCells] = useState([]);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [phase, setPhase] = useState("idle");
  const [timeLeft, setTimeLeft] = useState(60);
  const [particles, setParticles] = useState([]);
  const [shake, setShake] = useState(false);
  const [floatScores, setFloatScores] = useState([]);
  const [totalScore, setTotalScore] = useState(() => loadState().totalScore || 0);
  const timerRef = useRef(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const cfg = getLevelConfig(level);
  const gemPool = GEMS.slice(0, cfg.gemCount);

  // init board when entering game
  useEffect(() => {
    if (screen === "game") {
      setBoard(makeBoard(gemPool));
      setSelected(null);
      setMatchCells([]);
      setScore(0);
      setCombo(0);
      setPhase("idle");
      setTimeLeft(cfg.timeLimit);
    }
  }, [screen, level]);

  // timer
  useEffect(() => {
    if (screen !== "game" || phase === "matching" || phase === "falling") return;
    timerRef.current = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) { clearInterval(timerRef.current); setScreen("gameover"); return 0; }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [screen, phase]);

  // check level clear
  useEffect(() => {
    if (screen === "game" && score >= cfg.targetScore) {
      clearInterval(timerRef.current);
      const ns = totalScore + score;
      setTotalScore(ns);
      const nl = Math.min(100, level + 1);
      const nm = Math.max(maxLevel, nl);
      setMaxLevel(nm);
      saveState({ maxLevel: nm, totalScore: ns });
      setTimeout(() => setScreen("levelclear"), 300);
    }
  }, [score, screen]);

  const spawnParticles = useCallback((cells, snap) => {
    const ps = cells.map(([r,c]) => ({
      id:`${r}-${c}-${Date.now()}-${Math.random()}`,
      r, c, gem: snap[r][c],
      vx:(Math.random()-0.5)*80, vy:-(20+Math.random()*60),
    }));
    setParticles(p => [...p, ...ps]);
    setTimeout(() => setParticles(p => p.filter(x => !ps.find(q=>q.id===x.id))), 700);
  }, []);

  const spawnFloatScore = useCallback((pts, r, c) => {
    const id = `fs-${Date.now()}-${Math.random()}`;
    setFloatScores(p => [...p, {id, pts, r, c}]);
    setTimeout(() => setFloatScores(p => p.filter(x => x.id !== id)), 900);
  }, []);

  const processMatches = useCallback((currentBoard, currentCombo) => {
    const matched = findMatches(currentBoard);
    if (matched.length === 0) {
      setCombo(0); setPhase("idle");
      if (!hasValidMoves(currentBoard)) {
        setBoard(makeBoard(gemPool));
        setShake(true); setTimeout(() => setShake(false), 500);
      }
      return;
    }
    setMatchCells(matched);
    spawnParticles(matched, currentBoard);
    setPhase("matching");
    const mul = 1 + currentCombo * 0.5;
    const pts = Math.round(matched.length * 12 * mul * (1 + cfg.tier * 0.15));
    setScore(s => s + pts);
    setCombo(c => c + 1);
    // float score near center of match
    const midR = Math.round(matched.reduce((a,[r])=>a+r,0)/matched.length);
    const midC = Math.round(matched.reduce((a,[,c])=>a+c,0)/matched.length);
    spawnFloatScore(pts, midR, midC);

    setTimeout(() => {
      const nb = currentBoard.map(row=>[...row]);
      matched.forEach(([r,c]) => nb[r][c] = null);
      setMatchCells([]); setPhase("falling");
      setTimeout(() => {
        const fallen = applyGravity(nb, gemPool);
        setBoard(fallen);
        setTimeout(() => processMatches(fallen, currentCombo+1), 180);
      }, 220);
    }, 420);
  }, [gemPool, cfg.tier, spawnParticles, spawnFloatScore]);

  const handleCell = useCallback((r, c) => {
    if (screen !== "game" || phase !== "idle") return;
    if (!selected) { setSelected([r,c]); return; }
    const [sr,sc] = selected;
    const adj = (Math.abs(sr-r)===1 && sc===c)||(Math.abs(sc-c)===1 && sr===r);
    if (!adj) { setSelected([r,c]); return; }
    setSelected(null);
    const nb = board.map(row=>[...row]);
    [nb[sr][sc],nb[r][c]] = [nb[r][c],nb[sr][sc]];
    if (findMatches(nb).length === 0) {
      setShake(true); setTimeout(()=>setShake(false), 400); return;
    }
    setBoard(nb);
    processMatches(nb, combo);
  }, [board, selected, phase, screen, combo, processMatches]);

  const matchSet = new Set(matchCells.map(([r,c])=>`${r},${c}`));
  const timerPct = Math.max(0, (timeLeft / cfg.timeLimit) * 100);
  const timerColor = timerPct > 50 ? "#00e5ff" : timerPct > 25 ? "#ffd60a" : "#ff4d6d";

  // ── SCREENS ───────────────────────────────────────────────────────────────
  if (screen === "home") return <HomeScreen onPlay={()=>setScreen("levelmap")} maxLevel={maxLevel} totalScore={totalScore} />;
  if (screen === "levelmap") return <LevelMap level={level} maxLevel={maxLevel} onSelect={l=>{setLevel(l);setScreen("game");}} onBack={()=>setScreen("home")} />;
  if (screen === "levelclear") return <LevelClear level={level} score={score} cfg={cfg} onNext={()=>{setLevel(l=>Math.min(100,l+1));setScreen(level>=100?"home":"game");}} onMap={()=>setScreen("levelmap")} />;
  if (screen === "gameover") return <GameOver level={level} score={score} cfg={cfg} onRetry={()=>setScreen("game")} onMap={()=>setScreen("levelmap")} />;

  // ── GAME SCREEN ────────────────────────────────────────────────────────────
  const progress = Math.min(1, score / cfg.targetScore);
  return (
    <div style={S.root}>
      <Css />
      <div style={S.bgGrid}/>
      <div style={S.bgNebula}/>

      <div style={S.gameWrap}>
        {/* Top Bar */}
        <div style={S.topBar}>
          <button style={S.backBtn} onClick={()=>setScreen("levelmap")}>‹ MAP</button>
          <div style={S.levelTag}>
            <span style={{color:"#00e5ff",fontSize:10,letterSpacing:"0.15em"}}>LEVEL</span>
            <span style={{color:"#fff",fontSize:20,fontWeight:900,lineHeight:1}}>{level}</span>
            <span style={{color:"rgba(0,229,255,0.5)",fontSize:9,letterSpacing:"0.1em"}}>{cfg.tierName.toUpperCase()}</span>
          </div>
          <div style={{textAlign:"right"}}>
            <div style={{color:"rgba(0,229,255,0.6)",fontSize:9,letterSpacing:"0.15em"}}>SCORE</div>
            <div style={{color:"#ffd60a",fontSize:18,fontWeight:900,textShadow:"0 0 10px #ffd60a"}}>{score.toLocaleString()}</div>
          </div>
        </div>

        {/* Progress to target */}
        <div style={S.progressWrap}>
          <div style={S.progressTrack}>
            <div style={{...S.progressFill, width:`${progress*100}%`}}/>
            <div style={S.progressGem}>💎</div>
          </div>
          <div style={{display:"flex",justifyContent:"space-between",marginTop:3}}>
            <span style={{color:"rgba(0,229,255,0.5)",fontSize:9}}>{score.toLocaleString()}</span>
            <span style={{color:"rgba(0,229,255,0.5)",fontSize:9}}>TARGET {cfg.targetScore.toLocaleString()}</span>
          </div>
        </div>

        {/* Timer */}
        <div style={S.timerRow}>
          <div style={S.timerTrack}>
            <div style={{...S.timerFill, width:`${timerPct}%`, background:timerColor, boxShadow:`0 0 10px ${timerColor}`}}/>
          </div>
          <div style={{...S.timerNum, color:timerColor}}>{timeLeft}s</div>
          {combo>1 && <div style={S.comboTag}>⚡ ×{combo}</div>}
        </div>

        {/* Board */}
        <div style={{...S.boardOuter, animation: shake?"boardShake 0.4s ease":undefined}}>
          {/* floating particles */}
          <div style={S.particleLayer}>
            {particles.map(p=>(
              <div key={p.id} style={{
                position:"absolute",
                left:`${(p.c/COLS)*100+50/COLS}%`,
                top:`${(p.r/ROWS)*100+50/ROWS}%`,
                fontSize:18, pointerEvents:"none",
                "--vx":`${p.vx}px`,"--vy":`${p.vy}px`,
                animation:"gemFloat 0.7s ease-out forwards",
              }}>{p.gem}</div>
            ))}
            {floatScores.map(f=>(
              <div key={f.id} style={{
                position:"absolute",
                left:`${(f.c/COLS)*100+50/COLS}%`,
                top:`${(f.r/ROWS)*100+50/ROWS}%`,
                color:"#ffd60a", fontWeight:900, fontSize:13,
                textShadow:"0 0 8px #ffd60a", pointerEvents:"none",
                animation:"scoreFloat 0.9s ease-out forwards",
                whiteSpace:"nowrap",
              }}>+{f.pts}</div>
            ))}
          </div>
          <div style={S.board}>
            {board && board.map((row,r)=>row.map((gem,c)=>{
              const k=`${r},${c}`;
              const isSel = selected&&selected[0]===r&&selected[1]===c;
              const isMatch = matchSet.has(k);
              const meta = GEM_META[gem]||{color:"#fff",glow:"#fff"};
              return (
                <div key={k} onClick={()=>handleCell(r,c)} style={{
                  ...S.cell,
                  background: isSel
                    ? `radial-gradient(circle, ${meta.color}55 0%, ${meta.color}22 100%)`
                    : isMatch
                    ? `radial-gradient(circle, ${meta.color}44 0%, transparent 100%)`
                    : `linear-gradient(135deg, rgba(255,255,255,0.04), rgba(0,20,50,0.6))`,
                  border: isSel
                    ? `2px solid ${meta.color}`
                    : isMatch
                    ? `2px solid ${meta.color}`
                    : "1px solid rgba(0,150,255,0.1)",
                  boxShadow: isSel
                    ? `0 0 16px ${meta.glow}, inset 0 0 8px ${meta.color}33`
                    : isMatch
                    ? `0 0 12px ${meta.glow}`
                    : "none",
                  transform: isSel?"scale(1.12)":"scale(1)",
                  animation: isMatch?"gemPulse 0.42s ease-in-out infinite":undefined,
                  cursor: phase==="idle"?"pointer":"default",
                  transition:"all 0.12s ease",
                  zIndex: isSel?2:1,
                  position:"relative",
                }}>
                  <span style={{
                    fontSize:"clamp(16px,3vw,26px)",
                    filter: isMatch?"brightness(1.8) drop-shadow(0 0 6px "+meta.glow+")"
                          : isSel?"brightness(1.4)":"brightness(1)",
                    display:"block", transition:"filter 0.15s",
                    userSelect:"none",
                  }}>{gem}</span>
                </div>
              );
            }))}
          </div>
        </div>

        <Footer small />
      </div>
    </div>
  );
}

// ─── HOME SCREEN ─────────────────────────────────────────────────────────────
function HomeScreen({ onPlay, maxLevel, totalScore }) {
  return (
    <div style={S.root}>
      <Css/>
      <div style={S.bgGrid}/>
      <div style={S.bgNebula}/>
      {/* floating gem bg */}
      <div style={{position:"fixed",inset:0,overflow:"hidden",pointerEvents:"none",zIndex:0}}>
        {FLOAT_GEMS.map(g=>(
          <div key={g.id} style={{
            position:"absolute",
            left:`${g.x}%`,
            top:`${g.y}%`,
            fontSize:g.size,
            opacity:0.12,
            filter:`drop-shadow(0 0 8px ${GEM_META[g.gem]?.glow||"#fff"})`,
            "--drift":`${g.drift}px`,
            animation:`floatGem ${g.duration}s ${g.delay}s ease-in-out infinite alternate`,
          }}>{g.gem}</div>
        ))}
      </div>

      <div style={{...S.homeWrap, position:"relative",zIndex:1}}>
        {/* Hexagon logo */}
        <div style={S.hexWrap}>
          <div style={S.hexOuter}>
            <div style={S.hexInner}>
              <span style={S.hexGem}>💎</span>
            </div>
          </div>
          <div style={S.hexRing1}/>
          <div style={S.hexRing2}/>
        </div>

        <div style={S.homeTitle}>
          <span style={S.homeTitleD}>D</span>
          <span style={S.homeTitleIA}>IAMOND</span>
          <span style={{display:"block",fontSize:"clamp(26px,7vw,48px)",letterSpacing:"0.35em",color:"#00e5ff",textShadow:"0 0 30px #00bfff",marginTop:-8}}>RUSH</span>
        </div>

        <div style={S.homeSub}>
          <span style={S.homeSubChain}>◈ BASE CHAIN EDITION ◈</span>
        </div>

        <div style={S.homeStats}>
          <div style={S.homeStat}>
            <div style={S.homeStatVal}>{maxLevel}</div>
            <div style={S.homeStatLbl}>LEVEL REACHED</div>
          </div>
          <div style={S.homeStatDiv}/>
          <div style={S.homeStat}>
            <div style={S.homeStatVal}>{totalScore.toLocaleString()}</div>
            <div style={S.homeStatLbl}>TOTAL SCORE</div>
          </div>
          <div style={S.homeStatDiv}/>
          <div style={S.homeStat}>
            <div style={S.homeStatVal}>100</div>
            <div style={S.homeStatLbl}>LEVELS</div>
          </div>
        </div>

        <button style={S.playBtn} onClick={onPlay}>
          <span style={S.playBtnGem}>⬡</span>
          START MINING
        </button>

        <div style={S.howToWrap}>
          <div style={S.howToTitle}>HOW TO PLAY</div>
          <div style={S.howToGrid}>
            {[
              ["👆","Tap a gem\nthen tap adjacent"],
              ["🔗","Match 3+\nin a line"],
              ["⚡","Chain combos\nfor bonus points"],
              ["🏆","Hit target score\nbefore time's up"],
            ].map(([icon,text])=>(
              <div key={icon} style={S.howToCard}>
                <div style={{fontSize:22,marginBottom:5}}>{icon}</div>
                <div style={{fontSize:10,color:"rgba(180,220,255,0.7)",lineHeight:1.5,whiteSpace:"pre-line"}}>{text}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Gem legend */}
        <div style={S.gemLegend}>
          {GEMS.map(g=>(
            <div key={g} style={S.gemLegendItem}>
              <span style={{fontSize:18,filter:`drop-shadow(0 0 6px ${GEM_META[g].glow})`}}>{g}</span>
              <span style={{fontSize:8,color:"rgba(180,220,255,0.5)",marginTop:2}}>{GEM_META[g].label}</span>
            </div>
          ))}
        </div>

        <Footer />
      </div>
    </div>
  );
}

// ─── LEVEL MAP ────────────────────────────────────────────────────────────────
function LevelMap({ level, maxLevel, onSelect, onBack }) {
  const tiers = Array.from({length:10}, (_,i)=>i);
  return (
    <div style={S.root}>
      <Css/>
      <div style={S.bgGrid}/>
      <div style={S.bgNebula}/>
      <div style={{...S.gameWrap, maxWidth:500}}>
        <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:16}}>
          <button style={S.backBtn} onClick={onBack}>‹ HOME</button>
          <div style={{color:"#e0f7ff",fontSize:"clamp(14px,4vw,18px)",fontWeight:900,letterSpacing:"0.2em",textShadow:"0 0 15px #00bfff"}}>SELECT LEVEL</div>
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:14,overflowY:"auto",maxHeight:"75vh",paddingBottom:20}}>
          {tiers.map(tier=>{
            const tierCfg = getLevelConfig(tier*10+1);
            const tierColors = ["#4fc3f7","#ff4d6d","#ffd60a","#2dc653","#4895ef","#c084fc","#ff8c42","#a8d8ff","#ff6b9d","#ff4500"];
            const tc = tierColors[tier];
            return (
              <div key={tier}>
                <div style={{...S.tierHeader, borderColor:`${tc}44`, color:tc}}>
                  <span style={{fontSize:12}}>TIER {tier+1}</span>
                  <span style={{fontWeight:900,fontSize:13}}>{tierCfg.tierName.toUpperCase()}</span>
                  <span style={{fontSize:10,opacity:0.7}}>LV {tier*10+1}–{tier*10+10}</span>
                </div>
                <div style={S.tierGrid}>
                  {Array.from({length:10},(_,i)=>{
                    const lv = tier*10+i+1;
                    const unlocked = lv <= maxLevel;
                    const isCurrent = lv === level;
                    return (
                      <button key={lv}
                        disabled={!unlocked}
                        onClick={()=>unlocked&&onSelect(lv)}
                        style={{
                          ...S.lvBtn,
                          background: unlocked
                            ? isCurrent
                              ? `radial-gradient(circle, ${tc}44, ${tc}22)`
                              : `rgba(0,20,50,0.8)`
                            : "rgba(0,10,20,0.4)",
                          border: unlocked
                            ? `1px solid ${tc}${isCurrent?"ff":"55"}`
                            : "1px solid rgba(255,255,255,0.06)",
                          color: unlocked ? "#e0f7ff" : "rgba(255,255,255,0.2)",
                          boxShadow: isCurrent ? `0 0 14px ${tc}88` : "none",
                          cursor: unlocked?"pointer":"not-allowed",
                        }}>
                        {unlocked ? lv : "🔒"}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <Footer small/>
      </div>
    </div>
  );
}

// ─── LEVEL CLEAR ─────────────────────────────────────────────────────────────
function LevelClear({ level, score, cfg, onNext, onMap }) {
  const stars = score >= cfg.targetScore*1.5 ? 3 : score >= cfg.targetScore*1.2 ? 2 : 1;
  return (
    <div style={S.root}>
      <Css/>
      <div style={S.bgGrid}/>
      <div style={S.bgNebula}/>
      <div style={S.overlayCenter}>
        <div style={S.resultBox}>
          <div style={{fontSize:52,animation:"bounceIn 0.5s ease",marginBottom:8}}>💎</div>
          <div style={{...S.resultTitle, color:"#00e5ff"}}>LEVEL {level}</div>
          <div style={{color:"rgba(0,229,255,0.7)",fontSize:12,letterSpacing:"0.2em",marginBottom:16}}>CLEARED!</div>
          <div style={S.starsRow}>{[1,2,3].map(s=><span key={s} style={{fontSize:28,filter:s<=stars?"drop-shadow(0 0 8px #ffd60a)":undefined,opacity:s<=stars?1:0.2}}>⭐</span>)}</div>
          <div style={S.resultScore}>{score.toLocaleString()}</div>
          <div style={{color:"rgba(180,220,255,0.6)",fontSize:11,marginBottom:20}}>TARGET WAS {cfg.targetScore.toLocaleString()}</div>
          {level < 100 && <button style={S.playBtn} onClick={onNext}>NEXT LEVEL →</button>}
          {level >= 100 && <div style={{color:"#ffd60a",fontSize:14,fontWeight:900,marginBottom:12}}>🏆 ALL 100 LEVELS COMPLETE!</div>}
          <button style={{...S.playBtn,...S.btnGhost}} onClick={onMap}>LEVEL MAP</button>
        </div>
      </div>
    </div>
  );
}

// ─── GAME OVER ────────────────────────────────────────────────────────────────
function GameOver({ level, score, cfg, onRetry, onMap }) {
  return (
    <div style={S.root}>
      <Css/>
      <div style={S.bgGrid}/>
      <div style={S.bgNebula}/>
      <div style={S.overlayCenter}>
        <div style={S.resultBox}>
          <div style={{fontSize:44,marginBottom:8}}>💀</div>
          <div style={{...S.resultTitle,color:"#ff4d6d"}}>TIME'S UP</div>
          <div style={{color:"rgba(255,77,109,0.7)",fontSize:12,letterSpacing:"0.2em",marginBottom:16}}>LEVEL {level} FAILED</div>
          <div style={S.resultScore}>{score.toLocaleString()}</div>
          <div style={{color:"rgba(180,220,255,0.5)",fontSize:11,marginBottom:20}}>
            NEEDED {cfg.targetScore.toLocaleString()} · {Math.max(0,cfg.targetScore-score).toLocaleString()} SHORT
          </div>
          <button style={S.playBtn} onClick={onRetry}>TRY AGAIN</button>
          <button style={{...S.playBtn,...S.btnGhost}} onClick={onMap}>LEVEL MAP</button>
        </div>
      </div>
    </div>
  );
}

// ─── FOOTER ──────────────────────────────────────────────────────────────────
function Footer({ small }) {
  return (
    <div style={{...S.footer, marginTop: small?12:28}}>
      <div style={S.footerChain}>◈ BASE CHAIN EDITION ◈</div>
      <div style={S.footerCredits}>
        <span>Created by <strong style={{color:"#e0f7ff"}}>Vinay Singh Bisht</strong></span>
      </div>
      <div style={S.footerHandles}>
        <a href="https://x.com/Vinaysingh160" target="_blank" rel="noreferrer" style={S.handle}>
          <span style={{opacity:0.7}}>𝕏</span> @Vinaysingh160
        </a>
        <span style={{color:"rgba(0,229,255,0.2)"}}>|</span>
        <span style={S.handle}>
          <span style={{opacity:0.7}}>dc</span> _vinay_1610
        </span>
      </div>
    </div>
  );
}

// ─── CSS ──────────────────────────────────────────────────────────────────────
function Css() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=Rajdhani:wght@400;600;700&display=swap');
      *{box-sizing:border-box;margin:0;padding:0;}
      body{background:#030712;}
      ::-webkit-scrollbar{width:4px;}
      ::-webkit-scrollbar-track{background:rgba(0,0,0,0.3);}
      ::-webkit-scrollbar-thumb{background:rgba(0,200,255,0.3);border-radius:99px;}
      @keyframes gridScroll{0%{background-position:0 0}100%{background-position:40px 40px}}
      @keyframes glowPulse{0%,100%{opacity:0.5}50%{opacity:1}}
      @keyframes floatGem{0%{transform:translateY(0) rotate(0deg)}100%{transform:translateY(-40px) rotate(20deg)}}
      @keyframes gemFloat{0%{transform:translate(0,0);opacity:1}100%{transform:translate(var(--vx),var(--vy));opacity:0}}
      @keyframes scoreFloat{0%{transform:translate(-50%,0);opacity:1}100%{transform:translate(-50%,-40px);opacity:0}}
      @keyframes gemPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.2)}}
      @keyframes boardShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-7px)}40%{transform:translateX(7px)}60%{transform:translateX(-4px)}80%{transform:translateX(4px)}}
      @keyframes bounceIn{0%{transform:scale(0.3);opacity:0}60%{transform:scale(1.2)}100%{transform:scale(1);opacity:1}}
      @keyframes spinRing{from{transform:translate(-50%,-50%) rotate(0deg)}to{transform:translate(-50%,-50%) rotate(360deg)}}
      @keyframes spinRingRev{from{transform:translate(-50%,-50%) rotate(0deg)}to{transform:translate(-50%,-50%) rotate(-360deg)}}
      @keyframes hexPulse{0%,100%{box-shadow:0 0 30px #00bfff88,0 0 60px #00bfff33}50%{box-shadow:0 0 50px #00bfffcc,0 0 100px #00bfff55}}
      @keyframes titleGlow{0%,100%{text-shadow:0 0 40px #00bfff,0 0 80px #0066ff33}50%{text-shadow:0 0 60px #00e5ff,0 0 120px #0066ff66}}
      @keyframes progressPulse{0%,100%{opacity:1}50%{opacity:0.6}}
    `}</style>
  );
}

// ─── STYLES ───────────────────────────────────────────────────────────────────
const S = {
  root:{
    minHeight:"100vh",
    background:"#030712",
    display:"flex",alignItems:"center",justifyContent:"center",
    fontFamily:"'Orbitron', monospace",
    position:"relative",overflow:"hidden",
  },
  bgGrid:{
    position:"fixed",inset:0,
    backgroundImage:"linear-gradient(rgba(0,200,255,0.055) 1px,transparent 1px),linear-gradient(90deg,rgba(0,200,255,0.055) 1px,transparent 1px)",
    backgroundSize:"40px 40px",
    animation:"gridScroll 5s linear infinite",
    pointerEvents:"none",
  },
  bgNebula:{
    position:"fixed",inset:0,
    background:"radial-gradient(ellipse 70% 60% at 50% 40%, rgba(0,80,200,0.13) 0%, transparent 70%), radial-gradient(ellipse 40% 40% at 80% 80%, rgba(100,0,200,0.07) 0%, transparent 60%)",
    pointerEvents:"none",
    animation:"glowPulse 6s ease-in-out infinite",
  },

  // ── HOME ──
  homeWrap:{
    display:"flex",flexDirection:"column",alignItems:"center",
    padding:"24px 16px 16px",width:"100%",maxWidth:480,gap:0,
  },
  hexWrap:{position:"relative",width:110,height:110,margin:"0 auto 16px",},
  hexOuter:{
    position:"absolute",left:"50%",top:"50%",
    transform:"translate(-50%,-50%)",
    width:90,height:90,
    background:"radial-gradient(circle, rgba(0,100,255,0.4), rgba(0,20,80,0.9))",
    borderRadius:"30% 70% 70% 30% / 30% 30% 70% 70%",
    display:"flex",alignItems:"center",justifyContent:"center",
    animation:"hexPulse 3s ease-in-out infinite",
    border:"2px solid rgba(0,200,255,0.4)",
  },
  hexInner:{display:"flex",alignItems:"center",justifyContent:"center"},
  hexGem:{fontSize:44,filter:"drop-shadow(0 0 16px #4fc3f7)",animation:"glowPulse 2s ease-in-out infinite"},
  hexRing1:{
    position:"absolute",left:"50%",top:"50%",
    width:106,height:106,borderRadius:"50%",
    border:"1px solid rgba(0,200,255,0.25)",
    animation:"spinRing 12s linear infinite",
  },
  hexRing2:{
    position:"absolute",left:"50%",top:"50%",
    width:126,height:126,borderRadius:"50%",
    border:"1px dashed rgba(0,200,255,0.12)",
    animation:"spinRingRev 18s linear infinite",
  },

  homeTitle:{
    textAlign:"center",marginBottom:4,
    fontSize:"clamp(36px,10vw,64px)",
    fontWeight:900,letterSpacing:"0.12em",
    color:"#e0f7ff",lineHeight:1.05,
    animation:"titleGlow 4s ease-in-out infinite",
  },
  homeTitleD:{color:"#00e5ff",textShadow:"0 0 30px #00bfff"},
  homeTitleIA:{color:"#e0f7ff"},

  homeSub:{marginBottom:20,},
  homeSubChain:{
    fontSize:"clamp(9px,2.5vw,11px)",letterSpacing:"0.3em",
    color:"rgba(0,229,255,0.6)",
    border:"1px solid rgba(0,229,255,0.2)",
    borderRadius:99,padding:"4px 14px",
  },

  homeStats:{
    display:"flex",alignItems:"center",gap:0,
    background:"rgba(0,20,50,0.6)",
    border:"1px solid rgba(0,200,255,0.15)",
    borderRadius:14,padding:"14px 20px",marginBottom:22,width:"100%",
    backdropFilter:"blur(8px)",
  },
  homeStat:{flex:1,textAlign:"center"},
  homeStatVal:{fontSize:"clamp(18px,5vw,26px)",fontWeight:900,color:"#ffd60a",textShadow:"0 0 12px #ffd60a",lineHeight:1},
  homeStatLbl:{fontSize:8,color:"rgba(0,229,255,0.5)",letterSpacing:"0.12em",marginTop:3},
  homeStatDiv:{width:1,alignSelf:"stretch",background:"rgba(0,200,255,0.15)",margin:"0 8px"},

  playBtn:{
    background:"linear-gradient(135deg,#0055ff,#00ccff)",
    color:"#fff",border:"none",borderRadius:12,
    padding:"15px 36px",fontSize:"clamp(12px,3vw,14px)",
    fontWeight:700,letterSpacing:"0.18em",
    cursor:"pointer",fontFamily:"'Orbitron',monospace",
    boxShadow:"0 0 30px rgba(0,150,255,0.5),0 4px 20px rgba(0,0,0,0.4)",
    transition:"all 0.2s ease",width:"100%",maxWidth:280,
    display:"flex",alignItems:"center",justifyContent:"center",gap:8,
    marginBottom:8,
  },
  playBtnGem:{fontSize:16},
  btnGhost:{
    background:"transparent",
    border:"1px solid rgba(0,229,255,0.35)",
    color:"#00e5ff",boxShadow:"none",
  },

  howToWrap:{width:"100%",marginTop:20,marginBottom:16},
  howToTitle:{fontSize:9,letterSpacing:"0.25em",color:"rgba(0,229,255,0.5)",textAlign:"center",marginBottom:10},
  howToGrid:{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8},
  howToCard:{
    background:"rgba(0,20,50,0.5)",
    border:"1px solid rgba(0,200,255,0.1)",
    borderRadius:10,padding:"10px 6px",textAlign:"center",
  },

  gemLegend:{display:"flex",gap:10,flexWrap:"wrap",justifyContent:"center",marginBottom:8},
  gemLegendItem:{display:"flex",flexDirection:"column",alignItems:"center"},

  // ── FOOTER ──
  footer:{textAlign:"center",paddingBottom:16},
  footerChain:{fontSize:8,letterSpacing:"0.25em",color:"rgba(0,229,255,0.3)",marginBottom:8},
  footerCredits:{fontSize:11,color:"rgba(180,220,255,0.6)",marginBottom:5},
  footerHandles:{display:"flex",gap:12,justifyContent:"center",flexWrap:"wrap"},
  handle:{fontSize:10,color:"rgba(0,229,255,0.7)",textDecoration:"none",letterSpacing:"0.05em"},

  // ── GAME ──
  gameWrap:{
    display:"flex",flexDirection:"column",alignItems:"stretch",
    padding:"16px 12px",width:"100%",maxWidth:460,
    position:"relative",zIndex:1,
  },
  topBar:{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10},
  backBtn:{
    background:"transparent",border:"1px solid rgba(0,229,255,0.3)",
    color:"#00e5ff",fontSize:10,letterSpacing:"0.12em",
    padding:"6px 12px",borderRadius:8,cursor:"pointer",
    fontFamily:"'Orbitron',monospace",
  },
  levelTag:{display:"flex",flexDirection:"column",alignItems:"center"},

  progressWrap:{marginBottom:8},
  progressTrack:{
    height:10,background:"rgba(255,255,255,0.06)",borderRadius:99,
    overflow:"visible",position:"relative",
  },
  progressFill:{
    height:"100%",borderRadius:99,
    background:"linear-gradient(90deg,#0055ff,#00ccff)",
    boxShadow:"0 0 10px #00ccff",
    transition:"width 0.4s ease",
  },
  progressGem:{
    position:"absolute",right:4,top:"50%",transform:"translateY(-50%)",
    fontSize:14,animation:"progressPulse 1.5s ease-in-out infinite",
  },

  timerRow:{display:"flex",alignItems:"center",gap:8,marginBottom:10},
  timerTrack:{flex:1,height:6,background:"rgba(255,255,255,0.06)",borderRadius:99,overflow:"hidden"},
  timerFill:{height:"100%",borderRadius:99,transition:"width 0.9s linear,background 0.5s ease"},
  timerNum:{fontSize:12,fontWeight:700,letterSpacing:"0.1em",minWidth:28,textAlign:"right"},
  comboTag:{fontSize:10,fontWeight:700,color:"#ffd60a",textShadow:"0 0 8px #ffd60a",letterSpacing:"0.1em",animation:"glowPulse 0.5s ease-in-out infinite"},

  boardOuter:{
    position:"relative",width:"100%",aspectRatio:"1",
    borderRadius:16,overflow:"hidden",
    border:"1px solid rgba(0,200,255,0.2)",
    boxShadow:"0 0 50px rgba(0,80,200,0.25),inset 0 0 60px rgba(0,10,40,0.9)",
  },
  particleLayer:{position:"absolute",inset:0,pointerEvents:"none",zIndex:5},
  board:{
    display:"grid",
    gridTemplateColumns:`repeat(${COLS},1fr)`,
    gridTemplateRows:`repeat(${ROWS},1fr)`,
    width:"100%",height:"100%",gap:3,padding:6,
    background:"rgba(2,6,20,0.95)",
    boxSizing:"border-box",
  },
  cell:{
    display:"flex",alignItems:"center",justifyContent:"center",
    borderRadius:9,overflow:"hidden",
  },

  // ── LEVEL MAP ──
  tierHeader:{
    display:"flex",alignItems:"center",justifyContent:"space-between",
    border:"1px solid",borderRadius:8,padding:"6px 12px",marginBottom:6,
    background:"rgba(0,10,30,0.5)",
  },
  tierGrid:{display:"grid",gridTemplateColumns:"repeat(10,1fr)",gap:5,marginBottom:4},
  lvBtn:{
    aspectRatio:"1",borderRadius:8,
    fontSize:"clamp(9px,2vw,12px)",fontWeight:700,
    fontFamily:"'Orbitron',monospace",
    transition:"all 0.15s ease",
    display:"flex",alignItems:"center",justifyContent:"center",
  },

  // ── RESULT SCREENS ──
  overlayCenter:{
    position:"fixed",inset:0,
    background:"rgba(0,5,20,0.9)",
    backdropFilter:"blur(14px)",
    display:"flex",alignItems:"center",justifyContent:"center",
    zIndex:100,padding:16,
  },
  resultBox:{
    background:"linear-gradient(135deg,rgba(0,20,60,0.98),rgba(0,8,24,0.98))",
    border:"1px solid rgba(0,200,255,0.3)",
    borderRadius:20,padding:"36px 28px",textAlign:"center",
    maxWidth:340,width:"100%",
    boxShadow:"0 0 60px rgba(0,100,255,0.3)",
    display:"flex",flexDirection:"column",alignItems:"center",gap:8,
  },
  resultTitle:{fontSize:"clamp(20px,6vw,26px)",fontWeight:900,letterSpacing:"0.2em"},
  resultScore:{fontSize:"clamp(32px,9vw,48px)",fontWeight:900,color:"#ffd60a",textShadow:"0 0 24px #ffd60a"},
  starsRow:{display:"flex",gap:6,marginBottom:4},
};
