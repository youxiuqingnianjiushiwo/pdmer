import React, { useState, useRef, useEffect, useCallback } from 'react';
import './App.css';

// 引入组件 (确保这些文件都在 src 目录下)
import DrawingBoard from './DrawingBoard';
import DrawingBoard2 from './DrawingBoard2';
import MouseTrackComponent from './MouseTrackComponent';
import MouseTrackComponent2 from './MouseTrackComponent2';
import AudioSelectionPage from './AudioSelectionPage';

// --- 结果可视化组件 (保持不变) ---
const ResultChart = ({ arousalData, valenceData, title }) => {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !arousalData || !valenceData) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
    const width = rect.width;
    const height = rect.height;
    const padding = 40;
    ctx.clearRect(0, 0, width, height);
    // 坐标轴
    ctx.beginPath(); ctx.strokeStyle = '#333'; ctx.lineWidth = 1;
    ctx.moveTo(padding, padding); ctx.lineTo(padding, height - padding); ctx.lineTo(width - padding, height - padding); ctx.stroke();
    // 中心线
    ctx.beginPath(); ctx.setLineDash([5, 5]); ctx.strokeStyle = '#ccc';
    ctx.moveTo(padding, height / 2); ctx.lineTo(width - padding, height / 2); ctx.stroke(); ctx.setLineDash([]);

    const drawLine = (data, color) => {
      if (!data || !data.length) return;
      ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = 2;
      const stepX = (width - 2 * padding) / (data.length - 1);
      data.forEach((val, i) => {
        const normalizedY = (1 - val) / 2 * (height - 2 * padding) + padding;
        const x = padding + i * stepX;
        if (i === 0) ctx.moveTo(x, normalizedY); else ctx.lineTo(x, normalizedY);
      });
      ctx.stroke();
    };
    drawLine(arousalData, '#d32f2f');
    drawLine(valenceData, '#1976d2');
  }, [arousalData, valenceData]);
  return (
    <div style={{ marginTop: '20px', border: '1px solid #eee', padding: '10px', borderRadius: '8px', background: '#fff' }}>
      <h3 style={{ textAlign: 'center', margin: '10px 0' }}>{title}</h3>
      <canvas ref={canvasRef} style={{ width: '100%', height: '300px' }} />
      <div style={{ textAlign: 'center', fontSize: '12px', color: '#666' }}>
        <span style={{ color: '#d32f2f', marginRight: '15px' }}>● Arousal</span>
        <span style={{ color: '#1976d2' }}>● Valence</span>
      </div>
    </div>
  );
};

function App() {
  // --- 1. 状态定义 ---
  
  // 默认参考音频 (你可以根据实际情况修改这里的路径)
  // 这里的 key '-1', '0', '1' 对应按钮上的标签
  const [audioSelections1, setAudioSelections1] = useState({ '-1': null, '0': null, '1': null }); 
  const [audioSelections2, setAudioSelections2] = useState({ '-1': null, '0': null, '1': null });

  const [view, setView] = useState('main'); // 'select' | 'main'

  const [supportAudioNumber, setSupportAudioNumber] = useState('');
  const [targetAudioNumber, setTargetAudioNumber] = useState('');

  // 绘图与微调状态
  const [mousePosition1, setMousePosition1] = useState({ x: 0, y: 0 });
  const [mousePosition2, setMousePosition2] = useState({ x: 0, y: 0 });
  const [calibrationPoints, setCalibrationPoints] = useState([]);
  const [expData, setExpData] = useState({});
  
  const [isDrawing1, setIsDrawing1] = useState(false);
  const [isDrawing2, setIsDrawing2] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRunning1, setIsRunning1] = useState(false);
  const [isRunning2, setIsRunning2] = useState(false);
  
  const [arousalSeries, setArousalSeries] = useState([]);
  const [valenceSeries, setValenceSeries] = useState([]);
  const [progress, setProgress] = useState(0);

  // 核心业务状态
  const [supportData, setSupportData] = useState(null);
  const [adaptSteps, setAdaptSteps] = useState(16);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverResult, setServerResult] = useState(null);
  
  // 参考音频播放状态 (新增)
  const [activeRef1, setActiveRef1] = useState(null);
  const [isRefPlaying1, setIsRefPlaying1] = useState(false);
  const refAudio1 = useRef(new Audio());

  const [activeRef2, setActiveRef2] = useState(null);
  const [isRefPlaying2, setIsRefPlaying2] = useState(false);
  const refAudio2 = useRef(new Audio());

  const audioRef = useRef(null);
  const SAMPLE_RATE_HZ = 10;

  // --- 2. 回调与副作用 ---

  const handleArousalCurveReady = useCallback(({ series }) => setArousalSeries(series), []);
  const handleValenceCurveReady = useCallback(({ series }) => setValenceSeries(series), []);

  const handleAudioSelect1 = (label, selectedSrc) => {
    setAudioSelections1(prev => ({
      ...prev,
      [label]: selectedSrc,
    }));
  };

  const handleAudioSelect2 = (label, selectedSrc) => {
    setAudioSelections2(prev => ({
      ...prev,
      [label]: selectedSrc,
    }));
  };

  // 加载 exp.txt
  useEffect(() => {
    fetch('/audio/exp/exp.txt')
      .then(res => res.text())
      .then(text => {
        const lines = text.trim().split('\n');
        const data = {};
        for (let i = 0; i < lines.length; i += 3) {
          if (i + 1 < lines.length) {
            const name = lines[i].trim();
            const pts = lines[i + 1].split(',').map(p => parseFloat(p.trim()));
            data[name] = pts;
          }
        }
        setExpData(data);
      })
      .catch(console.error);
  }, []);

  // 更新校准点
  useEffect(() => {
    if (supportAudioNumber && expData[supportAudioNumber]) {
      setCalibrationPoints(expData[supportAudioNumber]);
    } else {
      setCalibrationPoints([]);
    }
  }, [supportAudioNumber, expData]);

  // 键盘控制 S/A
  useEffect(() => {
    const handleKey = (e) => {
      if (!supportAudioNumber) return;
      const toggle = (setter, runner) => {
        setter(prev => {
          const active = !prev;
          if (active && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play();
            setIsPlaying(true);
          } else if (audioRef.current) {
            audioRef.current.pause();
            setIsPlaying(false);
          }
          return active;
        });
        runner(p => !p);
      };
      if (e.key.toLowerCase() === 's') { e.preventDefault(); toggle(setIsDrawing1, setIsRunning1); }
      if (e.key.toLowerCase() === 'a') { e.preventDefault(); toggle(setIsDrawing2, setIsRunning2); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [supportAudioNumber]);

  const handleTimeUpdate = () => {
    if (audioRef.current && audioRef.current.duration) {
      setProgress((audioRef.current.currentTime / audioRef.current.duration) * 100);
    }
  };

  // --- 3. 参考音频控制逻辑 (新增补全) ---

  const handleRefAudio1 = (val) => {
    const src = audioSelections1[val];
    if (!src) return alert(`未配置 Arousal ${val} 的参考音频`);
    
    if (activeRef1 === val && isRefPlaying1) {
        refAudio1.current.pause();
        setIsRefPlaying1(false);
    } else {
        refAudio1.current.src = src;
        refAudio1.current.play();
        setActiveRef1(val);
        setIsRefPlaying1(true);
        refAudio1.current.onended = () => setIsRefPlaying1(false);
    }
  };

  const handleRefAudio2 = (val) => {
    const src = audioSelections2[val];
    if (!src) return alert(`未配置 Valence ${val} 的参考音频`);
    
    if (activeRef2 === val && isRefPlaying2) {
        refAudio2.current.pause();
        setIsRefPlaying2(false);
    } else {
        refAudio2.current.src = src;
        refAudio2.current.play();
        setActiveRef2(val);
        setIsRefPlaying2(true);
        refAudio2.current.onended = () => setIsRefPlaying2(false);
    }
  };

  // --- 4. 业务逻辑 ---

  const handleSaveTemplate = async () => {
    if (!supportAudioNumber || !arousalSeries.length || !valenceSeries.length) {
      alert("请先完成绘制！");
      return;
    }
    try {
      const resp = await fetch(`/audio/exp/${supportAudioNumber}.mp3`);
      if (!resp.ok) throw new Error("无法获取音频文件");
      const blob = await resp.blob();
      setSupportData({
        audioName: supportAudioNumber,
        audioBlob: blob,
        arousal: arousalSeries,
        valence: valenceSeries
      });
      alert("保存成功！");
    } catch (e) {
      alert("保存失败：" + e.message);
    }
  };

  const handlePredict = async () => {
    if (!supportData || !targetAudioNumber) return alert("请先保存曲线并输入目标音频编号");
    setIsSubmitting(true);
    setServerResult(null);
    try {
      const resp = await fetch(`/audio/exp/${targetAudioNumber}.mp3`);
      if (!resp.ok) throw new Error("无法获取目标音频");
      const queryBlob = await resp.blob();

      const fd = new FormData();
      fd.append('support_audio', supportData.audioBlob, 'support.mp3');
      fd.append('query_audio', queryBlob, 'query.mp3');
      fd.append('payload', JSON.stringify({
        arousal: supportData.arousal,
        valence: supportData.valence,
        adaptSteps: Number(adaptSteps),
        sampleRateHz: SAMPLE_RATE_HZ
      }));

      const res = await fetch('/api/predict', { method: 'POST', body: fd });
      if (!res.ok) throw new Error(`Server Error: ${res.status}`);
      const result = await res.json();
      setServerResult(result);
      setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 100);
    } catch (e) {
      alert("预测失败：" + e.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (view === 'select') {
    return (
      <div className="app-container">
        <header className="header">
          <h1>🎵 个性化音乐情感推荐系统</h1>
        </header>
        <AudioSelectionPage
          onAudioSelect1={handleAudioSelect1}
          onAudioSelect2={handleAudioSelect2}
          audioSelections1={audioSelections1}
          audioSelections2={audioSelections2}
          onClose={() => setView('main')}
        />
      </div>
    );
  }

  return (
    <div className="app-container">
      <header className="header">
        <h1>🎵 个性化音乐情感推荐系统</h1>
      </header>

      <button className="btn primary" onClick={() => setView('select')}>
        选择参考音频
      </button>

      <main>
        <section className="card support-card">
          <div className="card-header">
            <h2>Step 1: 个性化曲线绘制</h2>
          </div>
          
          <div className="input-row">
            <label>音频编号: </label>
            <input 
              type="text" 
              placeholder="例如: 0007_319"
              value={supportAudioNumber}
              onChange={e => setSupportAudioNumber(e.target.value)}
            />
          </div>

          {supportAudioNumber && (
            <audio 
              ref={audioRef} 
              src={`/audio/exp/${supportAudioNumber}.mp3`}
              onTimeUpdate={handleTimeUpdate}
              onEnded={() => setIsPlaying(false)}
              onError={(e) => console.error("Audio Load Error", e)}
            />
          )}

          {/* === Arousal 区域 === */}
<div className="draw-section-wrapper">
  <h2 style={{ color: '#d32f2f', marginTop: 0 }}>Arousal (唤醒度) - S 键</h2>

  {/* 一行两个画布 + 右侧参考按钮 */}
  <div className="draw-row">
    {/* 左：绘制曲线画布 */}
    <div className="canvas-col">
      <DrawingBoard
        onMouseMove={setMousePosition1}
        referenceAudios={audioSelections1}
        audioSrc={null}
        onDrawingStateChange={setIsDrawing1}
        isDrawing={isDrawing1}
        isPlaying={isPlaying}
        progress={progress}
        disableKeyboard={true}
      />
    </div>

    {/* 右：微调画布 + 参考音频按钮列 */}
    <div className="canvas-col canvas-col-right">
      <MouseTrackComponent
        mousePosition={mousePosition1}
        setMousePosition={setMousePosition1}
        calibrationPoints={calibrationPoints}
        isDrawing={isDrawing1}
        audioRef={audioRef}
        setIsPlaying={setIsPlaying}
        disableKeyboard={true}
        isRunning={isRunning1}
        onCurveReady={handleArousalCurveReady}
      />

      <div className="ref-chip-column">
        <button
          className={`ref-chip ${activeRef1 === '1' && isRefPlaying1 ? 'active' : ''}`}
          onClick={() => handleRefAudio1('1')}
        >
          1
        </button>
        <button
          className={`ref-chip ${activeRef1 === '0' && isRefPlaying1 ? 'active' : ''}`}
          onClick={() => handleRefAudio1('0')}
        >
          0
        </button>
        <button
          className={`ref-chip ${activeRef1 === '-1' && isRefPlaying1 ? 'active' : ''}`}
          onClick={() => handleRefAudio1('-1')}
        >
          -1
        </button>
      </div>
    </div>
  </div>
</div>


          <hr className="divider"/>

          {/* === Valence 区域 === */}
<div className="draw-section-wrapper">
  <h2 style={{ color: '#1976d2', marginTop: 0 }}>Valence (效价) - A 键</h2>

  <div className="draw-row">
    {/* 左：竖向绘制画布 */}
    <div className="canvas-col">
      <DrawingBoard2
        onMouseMove={(p) => setMousePosition2({ x: p.y, y: 1000 - p.x })}
        referenceAudios={audioSelections2}
        audioSrc={null}
        onDrawingStateChange={setIsDrawing2}
        isDrawing={isDrawing2}
        isPlaying={isPlaying}
        progress={progress}
        disableKeyboard={true}
      />
    </div>

    {/* 右：微调画布 + 参考音频按钮列 */}
    <div className="canvas-col canvas-col-right">
      <MouseTrackComponent2
        mousePosition={mousePosition2}
        setMousePosition={setMousePosition2}
        calibrationPoints={calibrationPoints}
        isDrawing={isDrawing2}
        audioRef={audioRef}
        setIsPlaying={setIsPlaying}
        disableKeyboard={true}
        isRunning={isRunning2}
        onCurveReady={handleValenceCurveReady}
      />

      <div className="ref-chip-column">
        <button
          className={`ref-chip ${activeRef2 === '1' && isRefPlaying2 ? 'active' : ''}`}
          onClick={() => handleRefAudio2('1')}
        >
          1
        </button>
        <button
          className={`ref-chip ${activeRef2 === '0' && isRefPlaying2 ? 'active' : ''}`}
          onClick={() => handleRefAudio2('0')}
        >
          0
        </button>
        <button
          className={`ref-chip ${activeRef2 === '-1' && isRefPlaying2 ? 'active' : ''}`}
          onClick={() => handleRefAudio2('-1')}
        >
          -1
        </button>
      </div>
    </div>
  </div>
</div>


          <button className="btn primary big" onClick={handleSaveTemplate}>
            保存
          </button>
          {supportData && <p className="success-msg">✅ 数据已就绪: {supportData.audioName}</p>}
        </section>

        {/* Step 2: Query */}
        <section className={`card query-card ${!supportData ? 'disabled' : ''}`}>
          <div className="card-header">
            <h2>Step 2: 预测新音频</h2>
            <span className="badge">Testing</span>
          </div>

          <div className="input-row">
            <input 
              type="text" 
              placeholder="输入目标音频编号 (如 0008_320)"
              value={targetAudioNumber}
              onChange={e => setTargetAudioNumber(e.target.value)}
              disabled={!supportData}
            />
            <input 
              type="number" 
              value={adaptSteps}
              onChange={e => setAdaptSteps(e.target.value)}
              style={{width: '80px', marginLeft: '10px'}}
              title="微调步数"
            />
          </div>

          <button className="btn action big" onClick={handlePredict} disabled={isSubmitting}>
            {isSubmitting ? '正在分析...' : '开始预测'}
          </button>

          {serverResult && (
            <div className="result-section">
              <ResultChart 
                arousalData={serverResult.predicted_arousal}
                valenceData={serverResult.predicted_valence}
                title={`预测结果: ${serverResult.target_audio}`} 
              />
              <div className="result-meta">
                 数据长度: {serverResult.len} | 采样步长: {serverResult.stepSec}s
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
