import React from 'react';
import AudioAxis1 from './audio1';
import AudioAxis2 from './audio2';

const AudioSelectionPage = ({
  onAudioSelect1,
  onAudioSelect2,
  audioSelections1,
  audioSelections2,
  onClose,
}) => {
  return (
    <div className="audio-section">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>参考音频选择</h1>
        <button className="btn primary" onClick={onClose}>
          返回主页面
        </button>
      </div>
      <div className="audio-axes">
        <div className="audio-axis-container">
          <h2>Arousal 参考音频</h2>
          <AudioAxis1 onAudioSelect={onAudioSelect1} />
        </div>
        <div className="audio-axis-container">
          <h2>Valence 参考音频</h2>
          <AudioAxis2 onAudioSelect={onAudioSelect2} />
        </div>
      </div>
      <div className="audio-selection-info">
        <div>
          <h3>Arousal 已选路径</h3>
          <pre>{JSON.stringify(audioSelections1, null, 2)}</pre>
        </div>
        <div>
          <h3>Valence 已选路径</h3>
          <pre>{JSON.stringify(audioSelections2, null, 2)}</pre>
        </div>
      </div>
      <button className="btn primary" onClick={onClose}>
        返回绘制页面
      </button>
    </div>
  );
};

export default AudioSelectionPage;
