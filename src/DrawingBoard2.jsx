import React, { useState, useEffect, useRef } from 'react';


const DrawingBoard2 = ({ onMouseMove, referenceAudios, audioSrc, onDrawingStateChange, isDrawing: propIsDrawing, isPlaying: propIsPlaying, progress: propProgress, disableKeyboard = false }) => {
  const [isDrawing, setIsDrawing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [activeReferenceAudio, setActiveReferenceAudio] = useState(null);
  const [isReferencePlaying, setIsReferencePlaying] = useState(false);
  
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const audioRef = useRef(null);
  const progressBarRef = useRef(null);
  const referenceAudioRef = useRef(null);

  // 使用传入的props状态，如果没有传入则使用本地状态
  const actualIsDrawing = propIsDrawing !== undefined ? propIsDrawing : isDrawing;
  const actualIsPlaying = propIsPlaying !== undefined ? propIsPlaying : isPlaying;
  const actualProgress = propProgress !== undefined ? propProgress : progress;

  // 当props变化时同步本地状态
  useEffect(() => {
    if (propIsDrawing !== undefined) {
      setIsDrawing(propIsDrawing);
    }
  }, [propIsDrawing]);

  useEffect(() => {
    if (propIsPlaying !== undefined) {
      setIsPlaying(propIsPlaying);
    }
  }, [propIsPlaying]);

  useEffect(() => {
    if (propProgress !== undefined) {
      setProgress(propProgress);
    }
  }, [propProgress]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctxRef.current = ctx;

    // 只有在不禁用键盘时才添加键盘事件监听器
    if (disableKeyboard) {
      return;
    }

    const handleKeydown = (e) => {
      if (e.key === 'a' || e.key === 'A') {
        e.preventDefault(); // 防止事件冲突
        console.log('DrawingBoard2 A key pressed, audioSrc:', audioSrc, 'audioRef:', audioRef.current);
        setIsDrawing(prev => {
          const newState = !prev;
          // 通知父组件绘画状态变化
          if (onDrawingStateChange) {
            onDrawingStateChange(newState);
          }
          
          // 音频控制逻辑
          if (audioRef.current && audioSrc) {
            if (prev) { // 如果当前是绘画状态，即将停止
              audioRef.current.pause();
              setIsPlaying(false);
              console.log('DrawingBoard2 audio paused');
            } else { // 如果当前不是绘画状态，即将开始
              audioRef.current.play();
              setIsPlaying(true);
              console.log('DrawingBoard2 audio playing');
            }
          } else {
            console.log('DrawingBoard2 audio not available');
          }
          
          return newState;
        });
      }
    };

    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, [isDrawing, onDrawingStateChange, disableKeyboard]);

  const getMousePositionOnCanvas = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleMouseDown = (e) => {
    if (actualIsDrawing) {
      const ctx = ctxRef.current;
      const { x, y } = getMousePositionOnCanvas(e);
      ctx.beginPath();
      ctx.moveTo(x, y);
    }
  };

  const handleMouseMove = (e) => {
    const { x, y } = getMousePositionOnCanvas(e);

    if (onMouseMove) onMouseMove({ x, y });

    if (actualIsDrawing) {
      const ctx = ctxRef.current;
      ctx.strokeStyle = 'red';
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  };

  const handlePlayPauseAudio = () => {
    if (audioRef.current) {
      if (audioRef.current.paused) {
        audioRef.current.play();
        setIsPlaying(true);
      } else {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      const progress = (audioRef.current.currentTime / audioRef.current.duration) * 100;
      setProgress(progress);
    }
  };

  const handleProgressBarClick = (e) => {
    if (!audioRef.current || !progressBarRef.current) return;
    
    const progressBarRect = progressBarRef.current.getBoundingClientRect();
    const clickPosition = (e.clientX - progressBarRect.left) / progressBarRect.width;
    const newTime = clickPosition * audioRef.current.duration;
    
    audioRef.current.currentTime = newTime;
    audioRef.current.play();
    setIsPlaying(true);
  };

  

  const handleReferenceAudio = (yValue) => {
    if (!referenceAudios || !referenceAudios[yValue]) {
      alert(`请先在音频选择页面设置 ${yValue} 参考音频`);
      return;
    }

    // 如果点击的是当前活动的音频
    if (activeReferenceAudio === yValue) {
      if (isReferencePlaying) {
        // 正在播放 -> 暂停
        referenceAudioRef.current.pause();
        setIsReferencePlaying(false);
      } else {
        // 已暂停 -> 从头播放
        referenceAudioRef.current.currentTime = 0;
        referenceAudioRef.current.play();
        setIsReferencePlaying(true);
      }
    } else {
      // 点击的是新音频
      // 停止之前的音频（如果有）
      if (referenceAudioRef.current) {
        referenceAudioRef.current.pause();
      }
      
      // 创建新的音频对象
      referenceAudioRef.current = new Audio(referenceAudios[yValue]);
      referenceAudioRef.current.play();
      setActiveReferenceAudio(yValue);
      setIsReferencePlaying(true);
      
      // 音频结束时重置状态
      referenceAudioRef.current.onended = () => {
        setIsReferencePlaying(false);
      };
    }
  };

 
  


  // 清理音频对象
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (referenceAudioRef.current) {
        referenceAudioRef.current.pause();
      }
    };
  }, []);

  return (
    <div className="board-root">
      <div className="top-controls-spacer" />
      <div className="drawcanvas">
        <canvas
          ref={canvasRef}
          width={1000}
          height={1400}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          style={{ border: '5px solid rgb(184, 184, 184)', borderRadius: '30px' }}
        />
      </div>

      <div className="board-media-row">
        <div className="progress-wrapper">
          <input
            ref={progressBarRef}
            type="range"
            value={actualProgress}
            onChange={(e) => {
              if (audioRef.current) {
                const newTime = (e.target.value / 100) * audioRef.current.duration;
                audioRef.current.currentTime = newTime;
              }
            }}
            onClick={handleProgressBarClick}
            max="100"
            step="0.1"
            className="progress-bar"
          />
        </div>
      </div>


      {audioSrc && (
        <audio
          ref={audioRef}
          src={audioSrc}
          onTimeUpdate={handleTimeUpdate}
          preload="auto"
        />
      )}
    </div>
  );
};

export default DrawingBoard2;
