import React, { useRef, useState, useEffect } from 'react';

const audioFiles = {
  '-1': [
    '/audio/V=-1/0171_314.MP3',
    '/audio/V=-1/1000_320.MP3',
    '/audio/V=-1/1026_314.MP3',
  ],
  '0': [
    '/audio/V=0/0001_306.MP3',
    '/audio/V=0/0021_307.MP3',
    '/audio/V=0/0184_303.MP3',
  ],
  '1': [
    '/audio/V=1/93-0013_039.MP3',
    '/audio/V=1/1023_302.MP3',
    '/audio/V=1/1037_309.MP3',
  ],
};

const audioColors = ['#FF6347', '#FFD700', '#32CD32', '#1E90FF'];

function AudioPlayer({ src, isSelected, onSelect, color }) {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const handleTogglePlayPause = () => {
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  return (
    <div
      style={{
        padding: '5px',
        marginBottom: '5px',
        display: 'flex',
        alignItems: 'center',
      }}
    >
      <div
        style={{
          width: '40px',
          height: '40px',
          backgroundColor: color,
          marginRight: '10px',
        }}
      ></div>

      <audio ref={audioRef} src={src} />
      <button
        onClick={handleTogglePlayPause}
        style={{ padding: '20px', background: 'none', border: 'none' }}
      >
        <img
          src="/volume.png"
          alt="播放"
          style={{ width: '30px', height: '30px' }}
        />
      </button>
      <button onClick={onSelect}>选择</button>
    </div>
  );
}

function AudioAxis2({ onAudioSelect }) {
  const axisLabels = [-1, 0, 1];
  const [selectedAudio, setSelectedAudio] = useState({
    '-1': null,
    '0': null,
    '1': null,
  });
  const [selectedColor, setSelectedColor] = useState({
    '-1': null,
    '0': null,
    '1': null,
  });

  const [chosenAudio, setChosenAudio] = useState({
    '-1': null,
    '0': null,
    '1': null,
  });

  const handleSelectAudio = (label, index) => {
    const selectedSrc = audioFiles[label][index];
    setChosenAudio((prevState) => ({
      ...prevState,
      [label]: selectedSrc,
    }));

    setSelectedAudio((prevState) => ({
      ...prevState,
      [label]: prevState[label] === index ? null : index,
    }));

    setSelectedColor((prevState) => ({
      ...prevState,
      [label]: prevState[label] === index ? null : audioColors[index],
    }));

    onAudioSelect(label, selectedSrc);
  };

  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;

    ctx.clearRect(0, 0, width, height);
    ctx.beginPath();
    ctx.moveTo(50, height / 2);
    ctx.lineTo(width - 50, height / 2);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.stroke();

    axisLabels.forEach((label, index) => {
      const xPos = (width / 4) * (index + 1);
      ctx.beginPath();
      ctx.arc(xPos, height / 2, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#000';
      ctx.fill();

      ctx.font = '16px Arial';
      ctx.fillText(label, xPos - 10, height / 2 + 20);

      if (selectedColor[label]) {
        ctx.beginPath();
        ctx.arc(xPos, height / 2, 8, 0, Math.PI * 2);
        ctx.fillStyle = selectedColor[label];
        ctx.fill();
      }
    });
  }, [selectedColor]);

  return (
    <div className="axis-container" style={{ textAlign: 'center' }}>
      <canvas
        ref={canvasRef}
        width={2000}
        height={60}
        style={{ marginBottom: '40px' }}
      ></canvas>

      <div
        className="axis"
        style={{ display: 'flex', justifyContent: 'space-around' }}
      >
        {axisLabels.map((label) => (
          <div
            key={label}
            className="axis-label"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <span>{label}</span>

            <div className="audio-buttons">
              {audioFiles[label].map((audioSrc, index) => (
                <div key={index} className="audio-player">
                  <AudioPlayer
                    src={audioSrc}
                    isSelected={selectedAudio[label] === index}
                    onSelect={() => handleSelectAudio(label, index)}
                    color={audioColors[index]}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default AudioAxis2;

