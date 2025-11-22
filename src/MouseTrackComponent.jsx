/* eslint-disable react-hooks/exhaustive-deps */
import React, { useState, useEffect, useRef, useCallback } from 'react';

const MouseTrackComponent = ({ mousePosition, setMousePosition, calibrationPoints = [], isDrawing, audioRef: externalAudioRef, setIsPlaying: externalSetIsPlaying, axisLabel = "唤醒度", disableKeyboard = false, isRunning: propIsRunning, onCurveReady }) => {
  const [time, setTime] = useState(0);  // 保存当前计时时间
  const [isRunning, setIsRunning] = useState(false);  // 判断计时器是否在运行
  
  // 使用传入的props状态，如果没有传入则使用本地状态
  const actualIsRunning = propIsRunning !== undefined ? propIsRunning : isRunning;
  
  // 监控actualIsRunning状态变化
  useEffect(() => {
    console.log(`🔄 [状态变化] actualIsRunning变为: ${actualIsRunning}, 当前时间: ${time}s, 来源: ${propIsRunning !== undefined ? 'props' : 'local'}`);
  }, [actualIsRunning, time, propIsRunning]);

  // 当props变化时同步本地状态
  useEffect(() => {
    if (propIsRunning !== undefined) {
      setIsRunning(propIsRunning);
    }
  }, [propIsRunning]);
  const [intervalId, setIntervalId] = useState(null);  // 用来保存 setInterval 返回的 id
  const [draggingPointIndex, setDraggingPointIndex] = useState(null); // 当前被拖动的点索引
  const [points, setPoints] = useState([]);  // 存储所有点
  const [, setSlopes] = useState([]); // 存储每对相邻点之间的斜率
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 }); // 初始拖动位置
  const [draggedPoints, setDraggedPoints] = useState([]); // 存储所有红色点的初始位置
  const [tempDragPoints, setTempDragPoints] = useState([]); // 拖拽过程中的临时点数据
  const [line, setLine] = useState({ x: 0, y: 0 }); // 默认值是一个对象,用来保存虚线的起始位置和Y坐标
  const [isEditingIntervalupper, setIsEditingIntervalupper] = useState(false); // 是否处于上区间编辑状态
  const [isEditingIntervallower, setIsEditingIntervallower] = useState(false); // 是否处于上区间编辑状态
  const [upperIntervals, setUpperIntervals] = useState([]);  // 存储每个点的上区间
  const [lowerIntervals, setLowerIntervals] = useState([]);  // 存储每个点的下区间
  const [activePointIndex, setActivePointIndex] = useState(null); // 当前被右键点击的点的索引
  const canvasRef = useRef(null);  // 创建 canvasRef 引用
  const audioRef = useRef(null);
  const [, setProgress] = useState(0);

  const getCanvasMousePos = (canvas, event) => {
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  };

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const yToEmotion = useCallback((y) => {
    const clampedY = clamp(y, 50, 950);
    return -((clampedY - 500) / 450);
  }, []);
  const prevRunningRef = useRef(actualIsRunning);
  const pointsRef = useRef(points);
  useEffect(() => { pointsRef.current = points; }, [points]);

  // 为指定的点数据生成校准点信息
  const generateCalibrationPointsWithData = (pointsData) => {
    if (!calibrationPoints || calibrationPoints.length === 0) {
      return pointsData.map((point, index) => ({ ...point, isGreen: false }));
    }

    // 创建包含所有校准点时间的扩展点集  
    // 不再使用固定的0.1秒间隔计算，因为现在时间是连续的
    let allCalibrationTimes = calibrationPoints;
    let maxCalibTime = Math.max(...allCalibrationTimes);
    let maxUserTime = pointsData.length > 0 ? Math.max(...pointsData.map(p => p.x)) : 0;
    
    console.log(`🔍 [虚拟点生成判断 - 详细] maxCalibTime: ${maxCalibTime}s, maxUserTime: ${maxUserTime.toFixed(1)}s`);
    console.log(`🔍 [虚拟点生成判断 - 30秒检查] 用户是否有30秒附近的点:`, pointsData.filter(p => Math.abs(p.x - 30) < 0.2).map(p => `${p.x.toFixed(1)}s`));
    
    console.log(`🔍 [虚拟点生成判断] 需要生成虚拟点? ${maxCalibTime > maxUserTime ? '是' : '否'} (${maxCalibTime} > ${maxUserTime.toFixed(1)})`);
    
    // 扩展点集以包含所有校准点
    let extendedPoints = [...pointsData];
    
    // 追踪30秒处的点在复制过程中的状态
    const index30 = extendedPoints.findIndex(p => Math.abs(p.x - 30) < 0.1);
    if (index30 >= 0) {
      console.log(`🔍 [扩展点复制 - 30秒点] 在原始数组中找到30秒附近点，索引: ${index30}, 时间: ${extendedPoints[index30].x.toFixed(1)}s, isVirtual: ${extendedPoints[index30].isVirtual}`);
    } else {
      console.log(`🔍 [扩展点复制 - 30秒点] 原始数组中没有30秒附近的点`);
    }
    
    // 如果校准点时间超出了用户绘制的时间范围，添加虚拟点用于显示校准点
    if (maxCalibTime > maxUserTime) {
      console.log(`🔧 [生成虚拟点] 需要为超出用户绘制时间的校准点生成虚拟点`);
      
      // 为每个需要的校准点时间生成虚拟点
      allCalibrationTimes.forEach(calibTime => {
        if (calibTime > maxUserTime) {
          // 基于用户最后几个点的趋势来预测这个时间点的Y值
          let predictedY = 500; // 默认中心位置
          
          if (pointsData.length > 0) {
            if (pointsData.length >= 2) {
              // 使用最后两个点计算趋势
              const lastPoint = pointsData[pointsData.length - 1];
              const secondLastPoint = pointsData[pointsData.length - 2];
              const trend = (lastPoint.y - secondLastPoint.y) / (lastPoint.x - secondLastPoint.x);
              
              // 基于趋势预测
              const timeDiff = calibTime - lastPoint.x;
              predictedY = lastPoint.y + trend * timeDiff * 0.5; // 减缓趋势
              
              // 限制Y值在合理范围内
              predictedY = Math.max(50, Math.min(950, predictedY));
            } else {
              // 只有一个点时，使用该点的Y值
              predictedY = pointsData[pointsData.length - 1].y;
            }
          }
          
          extendedPoints.push({
            x: calibTime,
            y: predictedY,
            isVirtual: true
          });
          
          console.log(`🔧 [生成虚拟点] ${calibTime}s处，预测Y值: ${predictedY.toFixed(1)}`);
        }
      });
    }
    
    // 为所有点设置初始状态，确保真实用户点被标记为非虚拟点
    const updatedPoints = extendedPoints.map((point, index) => {
      const newPoint = { 
        ...point, 
        isGreen: false,
        // 如果点没有isVirtual属性，说明是用户真实绘制的点，标记为非虚拟
        isVirtual: point.isVirtual || false
      };
      
      // 特别追踪30秒处的点
      if (Math.abs(point.x - 30) < 0.01) {
        console.log(`🔍 [点状态初始化 - 30秒点] 索引: ${index}, 原始isVirtual: ${point.isVirtual}, 设置后isVirtual: ${newPoint.isVirtual}`);
      }
      
      return newPoint;
    });
    
    // 调试信息：显示点数组的范围 (generateCalibrationPointsWithData)
    if (updatedPoints.length > 0) {
      console.log(`[generateCalibrationPointsWithData] 点数组范围：${updatedPoints[0].x}s - ${updatedPoints[updatedPoints.length - 1].x}s，共${updatedPoints.length}个点`);
      console.log(`[generateCalibrationPointsWithData] 校准点时间：`, calibrationPoints);
      console.log(`[generateCalibrationPointsWithData] 原始用户点数: ${pointsData.length}, 最后用户点时间: ${pointsData.length > 0 ? pointsData[pointsData.length-1].x : 'N/A'}s`);
    }
    
    // 标记校准点 - 优先匹配真实用户点，而不是虚拟点
    calibrationPoints.forEach(calibTime => {
      // 先查找非虚拟点中最接近的
      let closestRealIndex = -1;
      let minRealDiff = Infinity;
      
      // 再查找所有点中最接近的（包括虚拟点）
      let closestIndex = -1;
      let minDiff = Infinity;
      
      for (let i = 0; i < updatedPoints.length; i++) {
        const timeDiff = Math.abs(updatedPoints[i].x - calibTime);
        
        // 记录最接近的点（包括虚拟点）
        if (timeDiff < minDiff) {
          minDiff = timeDiff;
          closestIndex = i;
        }
        
        // 记录最接近的真实点（排除虚拟点）
        if (!updatedPoints[i].isVirtual && timeDiff < minRealDiff) {
          minRealDiff = timeDiff;
          closestRealIndex = i;
        }
      }
      
      // 优先使用真实点，如果真实点在合理范围内（0.2秒内）
      let selectedIndex = -1;
      let selectedDiff = Infinity;
      
      if (closestRealIndex >= 0 && minRealDiff <= 0.2) {
        selectedIndex = closestRealIndex;
        selectedDiff = minRealDiff;
        console.log(`🎯 [校准点匹配] ${calibTime}s 优先匹配真实点，索引: ${selectedIndex}, 误差: ${selectedDiff.toFixed(3)}s`);
      } else if (closestIndex >= 0 && minDiff <= 0.1) {
        selectedIndex = closestIndex;
        selectedDiff = minDiff;
        console.log(`🎯 [校准点匹配] ${calibTime}s 使用虚拟点，索引: ${selectedIndex}, 误差: ${selectedDiff.toFixed(3)}s`);
      }
      
      // 标记选中的校准点
      if (selectedIndex >= 0) {
        updatedPoints[selectedIndex].isGreen = true;
        // 详细调试信息：记录校准点匹配情况
        const matchedPoint = updatedPoints[selectedIndex];
        console.log(`[generateCalibrationPointsWithData] 校准点 ${calibTime}s 匹配到索引 ${selectedIndex}，实际时间 ${matchedPoint.x}s，Y位置 ${matchedPoint.y.toFixed(1)}，误差 ${selectedDiff.toFixed(3)}s，是否虚拟点: ${matchedPoint.isVirtual || false}`);
        
        // 特别检查30秒校准点
        if (Math.abs(calibTime - 30) < 0.01) {
          console.log(`🔍 [generateCalibrationPointsWithData - 30秒校准点详情]`);
          console.log(`   - 匹配的点索引: ${closestIndex}`); 
          console.log(`   - 匹配的点坐标: (${matchedPoint.x}s, ${matchedPoint.y.toFixed(1)})`);
          console.log(`   - 是否虚拟点: ${matchedPoint.isVirtual || false}`);
          console.log(`   - 原始用户点数组中第300个点 (30s):`, pointsData[300] ? `(${pointsData[300].x}s, ${pointsData[300].y.toFixed(1)})` : '不存在');
          const maxUserTime = pointsData.length > 0 ? Math.max(...pointsData.map(p => p.x)) : 0;
          console.log(`   - 用户实际绘制的最大时间: ${maxUserTime.toFixed(1)}s`);
          console.log(`   - 用户是否真的画到了30秒: ${maxUserTime >= 30 ? '是' : '否，只画到' + maxUserTime.toFixed(1) + 's'}`);
        }
      } else {
        console.log(`[generateCalibrationPointsWithData] 校准点 ${calibTime}s 未找到匹配点，最近点误差 ${minDiff.toFixed(3)}s`);
      }
    });
    
    return updatedPoints;
  };

  // 根据校准点生成绿色校准点（基于音频绝对时间）
  // eslint-disable-next-line no-unused-vars
  const generateCalibrationPoints = () => {
    if (!calibrationPoints || calibrationPoints.length === 0) {
      return points.map((point, index) => ({ ...point, isGreen: false }));
    }

    // 创建包含所有校准点时间的扩展点集
    let allCalibrationIndices = calibrationPoints.map(calibTime => Math.round(calibTime / 0.1));
    let maxCalibIndex = Math.max(...allCalibrationIndices);
    let maxUserIndex = points.length - 1;
    
    // 扩展点集以包含所有校准点
    let extendedPoints = [...points];
    
    // 如果校准点超出了用户绘制的范围，添加虚拟点用于显示校准点
    if (maxCalibIndex > maxUserIndex) {
      // 计算基于最后几个点的趋势来预测虚拟点位置
      let lastY = 500; // 默认中心位置
      if (maxUserIndex >= 0) {
        lastY = extendedPoints[maxUserIndex].y;
        
        // 如果有至少2个点，计算趋势
        if (maxUserIndex >= 1) {
          const secondLastY = extendedPoints[maxUserIndex - 1].y;
          const trend = lastY - secondLastY;
          
          // 基于趋势预测，但限制在合理范围内
          for (let i = maxUserIndex + 1; i <= maxCalibIndex; i++) {
            const steps = i - maxUserIndex;
            let predictedY = lastY + trend * steps * 0.5; // 减缓趋势以避免过度外推
            
            // 限制Y值在合理范围内 (50-950)
            predictedY = Math.max(50, Math.min(950, predictedY));
            
            extendedPoints.push({
              x: i * 0.1,
              y: predictedY,
              isVirtual: true // 标记为虚拟点，不用于曲线绘制
            });
          }
        } else {
          // 只有一个点时，使用该点的Y值
          for (let i = maxUserIndex + 1; i <= maxCalibIndex; i++) {
            extendedPoints.push({
              x: i * 0.1,
              y: lastY,
              isVirtual: true
            });
          }
        }
      } else {
        // 没有用户点时，使用默认中心位置
        for (let i = maxUserIndex + 1; i <= maxCalibIndex; i++) {
          extendedPoints.push({
            x: i * 0.1,
            y: 500,
            isVirtual: true
          });
        }
      }
    }
    
    // 为所有点设置初始状态
    const updatedPoints = extendedPoints.map((point, index) => ({ 
      ...point, 
      isGreen: false 
    }));
    
    // 标记校准点
    calibrationPoints.forEach(calibTime => {
      // 查找最接近校准时间的点，允许一定误差
      let closestIndex = -1;
      let minDiff = Infinity;
      
      for (let i = 0; i < updatedPoints.length; i++) {
        const timeDiff = Math.abs(updatedPoints[i].x - calibTime);
        if (timeDiff < minDiff) {
          minDiff = timeDiff;
          closestIndex = i;
        }
      }
      
      // 如果找到的点与校准时间差距在0.1秒内，标记为校准点
      if (closestIndex >= 0 && minDiff <= 0.1) {
        updatedPoints[closestIndex].isGreen = true;
        // 调试信息：记录校准点匹配情况
        console.log(`校准点 ${calibTime}s 匹配到索引 ${closestIndex}，实际时间 ${updatedPoints[closestIndex].x}s，误差 ${minDiff.toFixed(3)}s`);
      } else {
        console.log(`校准点 ${calibTime}s 未找到匹配点，最近点误差 ${minDiff.toFixed(3)}s`);
      }
    });
    
    return updatedPoints;
  };

  // 添加点的函数
  const addPoint = () => {
    // 如果是第一个点（time=0），使用画布中心位置
    const yPosition = time === 0 ? 500 : parseFloat(mousePosition.y);
    setPoints((prevPoints) => [
      ...prevPoints,
      { x: parseFloat(time), y: yPosition },  // 添加新点
    ]);
  };

  // 检查鼠标是否在点上
  const isPointNear = (mouseX, mouseY, pointX, pointY) => {
    const distance = Math.sqrt((mouseX - pointX) ** 2 + (mouseY - pointY) ** 2);
    return distance < 10; // 10 是阈值，表示点的大小范围
  };

  //处理鼠标右键点击
  const handleContextMenu = (e) => {
    e.preventDefault(); // 阻止默认的右键菜单
  
    const { x: mouseX, y: mouseY } = getCanvasMousePos(canvasRef.current, e);
  
    // 查找被点击的点
    // 使用与绘制时相同的坐标计算和数据源
    const maxDisplayTime = Math.max(time, ...(calibrationPoints || []));
    const extendedPointsForClick = generateCalibrationPointsWithData(points);
    
    console.log(`🖱️ [MouseTrackComponent 右键点击] 检测位置: (${mouseX}, ${mouseY}), 扩展点数组长度: ${extendedPointsForClick.length}`);
    
    for (let i = 0; i < extendedPointsForClick.length; i++) {
      const point = extendedPointsForClick[i];
      const canvasX = point.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
      const canvasY = point.y - 50;
  
      if (isPointNear(mouseX, mouseY, canvasX, canvasY)) {
        console.log(`🖱️ [MouseTrackComponent 右键点击] 点击了点，索引: ${i}, 时间: ${point.x}s, 是否虚拟点: ${point.isVirtual}`);
        
        // 如果点击的是虚拟点，我们需要特殊处理，因为它在原始points数组中不存在
        if (point.isVirtual) {
          console.log(`⚠️ [MouseTrackComponent 右键点击] 虚拟点暂不支持上下界编辑`);
          return; // 虚拟点不支持上下界编辑
        }
        
        // 对于真实点，需要找到在原始points数组中的索引
        // 只匹配X坐标（时间），因为同一时间点通常只有一个用户绘制的点
        let realPointIndex = -1;
        for (let j = 0; j < points.length; j++) {
          if (Math.abs(points[j].x - point.x) < 0.01) {
            realPointIndex = j;
            break;
          }
        }
        
        if (realPointIndex >= 0) {
          setActivePointIndex(realPointIndex); // 记录当前右键点击的点在原始数组中的索引
          setIsEditingIntervalupper(true); // 进入上区间编辑状态
          
          // 🔄 只清除当前点的旧上下界，保留其他点的上下界
          const updatedUpperIntervals = [...upperIntervals];
          const updatedLowerIntervals = [...lowerIntervals];

          // 清除当前点的上下界（设置为null），等待用户重新设置
          updatedUpperIntervals[realPointIndex] = null;
          updatedLowerIntervals[realPointIndex] = null;

          // 更新状态
          setUpperIntervals(updatedUpperIntervals);
          setLowerIntervals(updatedLowerIntervals);
          
          console.log(`✅ [MouseTrackComponent 右键点击] 设置活动点索引: ${realPointIndex}, 清除了所有旧的上下界，进入上区间编辑模式`);
        }
        break;
      }
    }
  };

  // 处理鼠标按下事件
  const handleMouseDown = (e) => {
  const { x: mouseX, y: mouseY } = getCanvasMousePos(canvasRef.current, e);

  if(isEditingIntervalupper && activePointIndex !== null) {
    // 只修改 ActivePointIndex 对应的点的上区间
    const updatedUpperIntervals = [...upperIntervals]; // 克隆当前上区间数组
  
    // 更新当前点的上区间 y 坐标为 mouseY
    updatedUpperIntervals[activePointIndex] = { x: points[activePointIndex].x, y: mouseY + 50};
  
    // 更新状态
    setUpperIntervals(updatedUpperIntervals);
    setIsEditingIntervalupper(false);
    setIsEditingIntervallower(true);
    return;
  }

  if(isEditingIntervallower && activePointIndex !== null) {
    // 只修改 ActivePointIndex 对应的点的上区间
    const updatedLowerIntervals = [...lowerIntervals]; // 克隆当前上区间数组
  
    // 更新当前点的上区间 y 坐标为 mouseY
    updatedLowerIntervals[activePointIndex] = { x: points[activePointIndex].x, y: mouseY + 50};
  
    // 更新状态
    setLowerIntervals(updatedLowerIntervals);
    setIsEditingIntervallower(false);
    setLine(null);
    Enddrag(points);
    return;
  }

  // 查找被点击的点
  // 计算与绘制时相同的时间范围
  const maxDisplayTime = Math.max(time, ...(calibrationPoints || []));
  
  // 如果点击检测发现当前points数组没有包含必要的校准点，扩展points数组
  const extendedPointsForClick = generateCalibrationPointsWithData(points);
  
  // ⚠️ 重要：不要将包含虚拟点的数组设置为主状态
  // 虚拟点只应该用于显示和交互检测，不应该污染用户的真实绘制数据
  // if (extendedPointsForClick.length > points.length) {
  //   console.log(`[handleMouseDown] 检测到需要扩展points数组，从${points.length}个点扩展到${extendedPointsForClick.length}个点`);
  //   setPoints(extendedPointsForClick);
  // }
  
  console.log(`[handleMouseDown] 点击检测 - 原始points数组长度: ${points.length}, 扩展数组长度: ${extendedPointsForClick.length}`);
  console.log(`[handleMouseDown] 30秒校准点在原始points数组中的状态：`, points.find(p => Math.abs(p.x - 30) < 0.1));
  console.log(`[handleMouseDown] 30秒校准点在扩展数组中的状态：`, extendedPointsForClick.find(p => Math.abs(p.x - 30) < 0.1));
  
  // 使用扩展数组进行点击检测，但映射回原始数组索引
  for (let i = 0; i < extendedPointsForClick.length; i++) {
    const point = extendedPointsForClick[i];
    const canvasX = point.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
    const canvasY = point.y - 50;

    // 如果是绿色点且点击在绿色点上
    if (isPointNear(mouseX, mouseY, canvasX, canvasY) && point.isGreen) {
      // 如果是虚拟点，我们需要特殊处理
      if (point.isVirtual) {
        console.log(`[handleMouseDown] 点击了虚拟校准点 - 索引: ${i}, 时间: ${point.x}s`);
        // 对于虚拟点，我们不能设置draggingPointIndex，因为它在原始数组中不存在
        // 但我们仍然可以播放音频
        if (externalAudioRef && externalAudioRef.current) {
          let audioTime = point.x - 0.5;
          
          if (calibrationPoints) {
            const pointTime = point.x;
            const closestCalibTime = calibrationPoints.reduce((prev, curr) => 
              Math.abs(curr - pointTime) < Math.abs(prev - pointTime) ? curr : prev
            );
            
            if (Math.abs(closestCalibTime - pointTime) <= 0.1) {
              audioTime = closestCalibTime - 0.5;
            }
          }
          
          externalAudioRef.current.currentTime = Math.max(0, audioTime);
          externalAudioRef.current.play();
          if (externalSetIsPlaying) externalSetIsPlaying(true);
        
          const pauseAfterDelay = setTimeout(() => {
              if (externalAudioRef.current) {
                  externalAudioRef.current.pause();
                  if (externalSetIsPlaying) externalSetIsPlaying(false);
              }
              clearTimeout(pauseAfterDelay);
          }, 1000);
        }
        return; // 虚拟点不支持拖拽
      }
      
      setDraggingPointIndex(i); // 记录当前被拖动的点
      setDragStart({ x: point.x, y: point.y }); // 记录绿色点的初始位置

      console.log(`[handleMouseDown] 点击了真实校准点 - 索引: ${i}, 时间: ${point.x}s`);

      if (externalAudioRef && externalAudioRef.current) {
        // 对于校准点，查找对应的实际校准时间
        let audioTime = point.x - 0.5;
        
        // 查找最接近的校准时间，确保播放正确的音频位置
        if (calibrationPoints && point.isGreen) {
          const pointTime = point.x;
          const closestCalibTime = calibrationPoints.reduce((prev, curr) => 
            Math.abs(curr - pointTime) < Math.abs(prev - pointTime) ? curr : prev
          );
          
          // 如果找到的校准时间与点的时间很接近，使用校准时间
          if (Math.abs(closestCalibTime - pointTime) <= 0.1) {
            audioTime = closestCalibTime - 0.5;
          }
        }
        
        externalAudioRef.current.currentTime = Math.max(0, audioTime);
        externalAudioRef.current.play();
        if (externalSetIsPlaying) externalSetIsPlaying(true);
      
        // 设置1秒后自动暂停
        const pauseAfterDelay = setTimeout(() => {
            if (externalAudioRef.current) {
                externalAudioRef.current.pause();
                if (externalSetIsPlaying) externalSetIsPlaying(false);
            }
            clearTimeout(pauseAfterDelay); // 清除定时器
        }, 1000);
      }

      const prevIndex = i - 1;
      const nextIndex = i + 1;

      // 找到当前绿色点左侧的绿色点
      let leftGreenIndex = prevIndex;
      while (leftGreenIndex >= 0 && !points[leftGreenIndex].isGreen) {
        leftGreenIndex--;
      }

      // 如果没有找到左侧的绿色点，确保它不会小于0
      if (leftGreenIndex < 0) leftGreenIndex = 0;

      // 找到当前绿色点右侧的绿色点
      let rightGreenIndex = nextIndex;
      while (rightGreenIndex < points.length && !points[rightGreenIndex].isGreen) {
        rightGreenIndex++;
      }

      // 如果没有找到右侧的绿色点，确保它不会超出数组边界
      if (rightGreenIndex >= points.length) rightGreenIndex = points.length;

      const redPoints = [];
      for (let j = leftGreenIndex + 1; j < rightGreenIndex; j++) {
        if (!points[j].isGreen) {
          redPoints.push({
            index: j,
            initialX: points[j].x,
            initialY: points[j].y,
          });
        }
      }
      setDraggedPoints(redPoints); // 存储这些红色点的初始位置
      break;
    }
  }
};

  // 处理鼠标移动事件
const handleMouseMove = (e) => {
  const { x: mouseX, y: mouseY } = getCanvasMousePos(canvasRef.current, e);

  if((isEditingIntervalupper || isEditingIntervallower) && activePointIndex !== null) {
    setMousePosition({ x: mouseX, y: mouseY }); // 将鼠标位置存储到 state 中
    setLine({ startX: 0, y: mouseY });
    const calibratedPointsForDraw = generateCalibrationPointsWithData(points);
    drawGraph(calibratedPointsForDraw); // 重绘图形
    return;
  }

  if (draggingPointIndex === null || dragStart === null) return;
  setMousePosition({ x: mouseX, y: mouseY }); // 将鼠标位置存储到 state 中
  setLine({ startX: 0, y: mouseY });

  // 计算绿色点的偏移量
  const deltaY = mouseY - dragStart.y + 50;

  // 计算新的Y坐标（移除上下界限制，允许自由拖动）
  let newY = dragStart.y + deltaY;

  // 更新绿色点的位置
  const updatedPoints = [...points];
  updatedPoints[draggingPointIndex] = {
    ...updatedPoints[draggingPointIndex],
    y: newY, // 使用限制后的y坐标
  };

  // 计算绿色点之间的红色点移动
  const prevIndex = draggingPointIndex - 1;
  const nextIndex = draggingPointIndex + 1;

  // 找到当前绿色点左侧的绿色点
  let leftGreenIndex = prevIndex;
  while (leftGreenIndex >= 0 && !updatedPoints[leftGreenIndex].isGreen) {
    leftGreenIndex--;
  }

  // 如果没有找到左侧的绿色点，确保它不会小于0
  if (leftGreenIndex < 0) leftGreenIndex = 0;

  // 找到当前绿色点右侧的绿色点
  let rightGreenIndex = nextIndex;
  while (rightGreenIndex < updatedPoints.length && !updatedPoints[rightGreenIndex].isGreen) {
    rightGreenIndex++;
  }

  // 如果没有找到右侧的绿色点，确保它不会超出数组边界
  if (rightGreenIndex >= updatedPoints.length) rightGreenIndex = updatedPoints.length;

  const updatedDraggedPoints = draggedPoints.map((redPoint) => {
    let reddeltaY = 0; // 存储最终的移动距离
  
    // 处理 redPoint < draggingPointIndex 的情况
    if (redPoint.index < draggingPointIndex) {
      // 左侧的绿色点移动的比例计算
      // 使用 `draggingPointIndex - leftGreenIndex` 来计算距离
      const leftDistance = Math.max(draggingPointIndex - leftGreenIndex, 1);
      reddeltaY = deltaY * (1 - Math.abs(redPoint.index - draggingPointIndex) / leftDistance);
    }
    
    // 处理 redPoint > draggingPointIndex 的情况
    else if (redPoint.index > draggingPointIndex) {
      // 右侧的绿色点移动的比例计算
      // 使用 `rightGreenIndex - draggingPointIndex` 来计算距离
      const rightDistance = Math.max(rightGreenIndex - draggingPointIndex, 1);
      reddeltaY = deltaY * (1 - Math.abs(redPoint.index - draggingPointIndex) / rightDistance);
    }
  
    return {
      ...redPoint,
      y: redPoint.initialY + reddeltaY, // 更新红色点的y坐标
    };
  });

  // 将红色点的移动反映到 updatedPoints 中
  updatedDraggedPoints.forEach((redPoint) => {
    updatedPoints[redPoint.index] = {
      ...updatedPoints[redPoint.index],
      y: redPoint.y, // 更新红色点的y坐标
    };
  });

  // 在拖拽过程中保存临时数据并重绘图形
  setTempDragPoints(updatedPoints);
  const calibratedPoints = generateCalibrationPointsWithData(updatedPoints);
  drawGraph(calibratedPoints); // 重绘图形
};

  // 处理鼠标释放事件
const handleMouseUp = () => {
  // 如果有临时拖拽数据，更新到points状态
  if (tempDragPoints.length > 0) {
    setPoints(tempDragPoints);
    Enddrag(tempDragPoints); // 使用最新的点数据
    setTempDragPoints([]);
  } else {
    Enddrag(points);
  }
  setDraggingPointIndex(null); // 释放当前拖动的点
  setDraggedPoints([]); // 清空被拖动的红色点
  setLine(null);
};

// 计算斜率
const calculateSlopes = (points) => {
  const slopes = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    
    // 计算斜率
    const slope = (p2.y - p1.y) / (p2.x - p1.x);
    slopes.push(slope);
  }
  return slopes;
};

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    // 只有在不禁用键盘时才添加键盘事件监听器
    if (disableKeyboard) {
      return;
    }
    
    // 监听键盘事件
    const handleKeydown = (e) => {
      if (e.key === 's') {
        setIsRunning((prev) => !prev); // 按下's'键时，反转isRunning的状态
      }
    };
    window.addEventListener('keydown', handleKeydown);
    return () => {
      window.removeEventListener('keydown', handleKeydown);
    };
  }, [disableKeyboard]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    // 如果计时器正在运行，每秒更新一次时间
    if (actualIsRunning) {
      console.log(`🚀 [定时器启动] actualIsRunning变为true，启动定时器`);
      
      // 使用音频时间同步定时器，如果没有音频则使用系统时间
      const startTime = Date.now();
      const id = setInterval(() => {
        if (externalAudioRef && externalAudioRef.current && !externalAudioRef.current.paused) {
          // 如果音频正在播放，使用音频时间
          const audioTime = externalAudioRef.current.currentTime;
          setTime(audioTime);
          console.log(`⏰ [音频同步] 定时器同步到音频时间: ${audioTime.toFixed(1)}s`);
        } else {
          // 如果音频停止或不存在，使用系统时间计算
          const elapsed = (Date.now() - startTime) / 1000;
          setTime(elapsed);
          console.log(`⏰ [系统时间] 定时器使用系统时间: ${elapsed.toFixed(1)}s`);
        }
      }, 100);
      setIntervalId(id);
      // 清除 interval 当组件卸载或者计时器停止时
      return () => clearInterval(id);
    } else {
      console.log(`⏹️ [定时器停止] actualIsRunning变为false，停止定时器，当前时间: ${time}s`);
      if (intervalId) {
        clearInterval(intervalId);  // 停止计时器
      }
    }
  }, [actualIsRunning]);  // 依赖于 isRunning

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    // 监听 time 的变化，在 time 更新后调用 addPoint
    if (time >= 0) {  // 从 time = 0 开始添加点，确保曲线从 x=0 开始
      addPoint(); // 每次 time 更新后调用 addPoint
      
      // 调试：记录定时器时间
      if (time % 5 === 0 && time > 0) { // 每5秒记录一次
        console.log(`🕐 [定时器状态] 当前时间: ${time}s, actualIsRunning: ${actualIsRunning}, points数量: ${points.length}`);
      }
      
      // 特别关注28-30秒的情况
      if (time >= 28 && time <= 30 && Math.abs(time * 10 % 10) < 0.1) { // 每0.1秒记录一次
        console.log(`🔍 [关键时刻] ${time.toFixed(1)}s - actualIsRunning: ${actualIsRunning}, points数量: ${points.length}`);
      }
      
      // 30秒提醒
      if (Math.abs(time - 30) < 0.05) {
        console.log(`🎯 [30秒到达] 已绘制到30秒！现在可以按S键停止绘制了`);
      }
    }
  }, [time]);  // 依赖 time，每次 time 变化时都会触发

  // 当定时器停止时，检查是否需要扩展points数组以包含所有校准点
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!actualIsRunning && calibrationPoints && calibrationPoints.length > 0) {
      const maxCalibTime = Math.max(...calibrationPoints);
      const maxPointTime = points.length > 0 ? Math.max(...points.map(p => p.x)) : 0;
      
      if (maxCalibTime > maxPointTime) {
        console.log(`[Timer停止后扩展] 需要扩展到校准点 ${maxCalibTime}s，当前最大时间 ${maxPointTime}s`);
        const extendedPoints = generateCalibrationPointsWithData(points);
        if (extendedPoints.length > points.length) {
          console.log(`[Timer停止后扩展] 从${points.length}个点扩展到${extendedPoints.length}个点`);
          
          // ⚠️ 重要：不要将包含虚拟点的数组设置为主状态
          // 虚拟点只应该用于显示，不应该污染用户的真实绘制数据
          // setPoints(extendedPoints); // 这行代码导致了虚拟点污染用户数据
          console.log(`[Timer停止后扩展] ⚠️ 跳过设置虚拟点到主状态，避免污染用户真实数据`);
        }
      }
    }
  }, [actualIsRunning, calibrationPoints]); // 当定时器停止或校准点改变时触发

  useEffect(() => {
    if (prevRunningRef.current && !actualIsRunning) {
      try {
        const series = pointsRef.current.map(p => yToEmotion(p.y));
        if (onCurveReady) {
          onCurveReady({ series, sampleRateHz: 10 });
        }
      } catch (e) {
        console.error('[MouseTrackComponent] 曲线回调失败:', e);
      }
    }
    prevRunningRef.current = actualIsRunning;
  }, [actualIsRunning, onCurveReady, yToEmotion]);

  // 绘制图形
  const drawGraph = (pointsToRender = points) => {
    const canvas = canvasRef.current;
    //const mouseY = e.nativeEvent.offsetY;
    const ctx = canvas.getContext("2d");

    // 清空画布
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 绘制坐标系（方式二样式）
    ctx.setLineDash([]); // 取消虚线，设置为实线
    const width = canvas.width;
    const height = canvas.height;
    const leftMargin = 100; // Y轴离左边的距离
    const centerY = height / 2;

    ctx.strokeStyle = 'black';
    ctx.lineWidth = 2;

    // 绘制 Y 轴（靠左侧，带箭头）
    ctx.beginPath();
    ctx.moveTo(leftMargin, height);
    ctx.lineTo(leftMargin, 20); // 轴线到距离顶部20像素处
    ctx.stroke();

    // 绘制Y轴箭头
    ctx.beginPath();
    ctx.moveTo(leftMargin, 20); // 箭头顶点
    ctx.lineTo(leftMargin - 8, 35); // 左侧箭头线
    ctx.lineTo(leftMargin + 8, 35); // 右侧箭头线
    ctx.closePath();
    ctx.fillStyle = 'black';
    ctx.fill();

    // 绘制 X 轴（从Y轴向右延伸）
    ctx.beginPath();
    ctx.moveTo(leftMargin, centerY);
    ctx.lineTo(width, centerY);
    ctx.stroke();

    // 绘制 Y 轴标记和文字
    ctx.fillStyle = 'black';
    ctx.font = '16px Arial';
    ctx.textAlign = 'center';
    
    // 1 (顶部)
    ctx.fillText('1', leftMargin - 25, 50);
    ctx.beginPath();
    ctx.moveTo(leftMargin - 10, centerY - 450);
    ctx.lineTo(leftMargin + 10, centerY - 450);
    ctx.stroke();

    // 0 (中心)
    ctx.fillText('0', leftMargin - 25, centerY + 5);
    ctx.beginPath();
    ctx.moveTo(leftMargin - 10, centerY);
    ctx.lineTo(leftMargin + 10, centerY);
    ctx.stroke();

    // -1 (底部)
    ctx.fillText('-1', leftMargin - 25, height - 50);
    ctx.beginPath();
    ctx.moveTo(leftMargin - 10, centerY + 450);
    ctx.lineTo(leftMargin + 10, centerY + 450);
    ctx.stroke();

    // 在 X 轴右端标记时间轴
    ctx.textAlign = 'center';
    ctx.fillText('时间 →', width - 100, centerY - 20);

    // 添加 Y 轴标签（横着显示在纵轴靠上侧）
    ctx.fillStyle = 'black';
    ctx.font = '32px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('唤醒度', leftMargin + 20, 50);

    // 直接使用传入的点数据
    const updatedPointsForDraw = pointsToRender;
    
    // 计算实际需要显示的时间范围（包括超出用户绘制的校准点）
    const maxDisplayTime = Math.max(time, ...(calibrationPoints || []));
    
    // 绘制点并标注
    updatedPointsForDraw.forEach((point, index) => {
      // 使用1600像素宽度替代1700，为最右边的校准点预留100像素空间
      const canvasX = point.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
      const canvasY = point.y - 50;

      ctx.beginPath();
      ctx.arc(canvasX, canvasY, 10, 0, Math.PI * 2); // 绘制圆点

      // 绘制点的坐标
      if(index === draggingPointIndex)
      {
        ctx.fillStyle = "black";
        ctx.font = "35px Arial";
        ctx.textAlign = "right";
        // 将canvasY坐标转换为-1到1的范围
        // 坐标系：Y=50对应1, Y=500对应0, Y=950对应-1
        const normalizedY = 1 - (canvasY - 50) / 450; // (canvasY - 50) / 450 将50-950映射到0-2，然后1-result得到1到-1
        ctx.fillText(`${normalizedY.toFixed(2)}`, canvasX , canvasY + 50);
      }

      // 根据 isGreen 设置点的颜色
      ctx.fillStyle = "red";
      if(point.isGreen)
      {
        ctx.fill();
      }

      // 获取对应点的上区间和下区间坐标（如果存在）
      // 对于虚拟点，不绘制上下区间线
      if (!point.isVirtual) {
        // 找到该点在原始points数组中的索引
        // 在拖动时只匹配X坐标（时间），因为Y坐标会在拖动过程中变化
        let realPointIndex = -1;
        for (let j = 0; j < points.length; j++) {
          if (Math.abs(points[j].x - point.x) < 0.01) {
            realPointIndex = j;
            break;
          }
        }
        
        if (realPointIndex >= 0) {
          const upperInterval = upperIntervals[realPointIndex];
          const lowerInterval = lowerIntervals[realPointIndex];
        
          // 绘制区间线：支持只有上界、只有下界，或上下界都有的情况
          if (upperInterval || lowerInterval) {
            ctx.strokeStyle = '#0080FF'; // 设置线条颜色为显眼的蓝色
            ctx.lineWidth = 5; // 设置线条宽度
            
            if (upperInterval && lowerInterval) {
              // 两个界限都存在：绘制完整的上下界竖条
              const upperY = upperInterval.y - 50;
              const lowerY = lowerInterval.y - 50;
              
              ctx.beginPath();
              ctx.moveTo(canvasX, upperY);
              ctx.lineTo(canvasX, lowerY);
              ctx.stroke();
              
              console.log(`🔵 [绘制完整上下界] 校准点索引: ${realPointIndex}, 上界: ${upperY.toFixed(1)}, 下界: ${lowerY.toFixed(1)}`);
            } else if (upperInterval) {
              // 只有上界：绘制从校准点到上界的竖条
              const upperY = upperInterval.y - 50;
              // 使用原始校准点的Y坐标，而不是扩展数组中可能被修改的坐标
              const originalPointY = points[realPointIndex].y - 50;
              
              ctx.beginPath();
              ctx.moveTo(canvasX, originalPointY);
              ctx.lineTo(canvasX, upperY);
              ctx.stroke();
              
              console.log(`🔵 [绘制上界] 校准点索引: ${realPointIndex}, 从原始点: ${originalPointY.toFixed(1)} 到上界: ${upperY.toFixed(1)}`);
            } else if (lowerInterval) {
              // 只有下界：绘制从校准点到下界的竖条
              const lowerY = lowerInterval.y - 50;
              // 使用原始校准点的Y坐标，而不是扩展数组中可能被修改的坐标
              const originalPointY = points[realPointIndex].y - 50;
              
              ctx.beginPath();
              ctx.moveTo(canvasX, originalPointY);
              ctx.lineTo(canvasX, lowerY);
              ctx.stroke();
              
              console.log(`🔵 [绘制下界] 校准点索引: ${realPointIndex}, 从原始点: ${originalPointY.toFixed(1)} 到下界: ${lowerY.toFixed(1)}`);
            }
          }
        }
      }
    });

    if(line){
    // 绘制蓝色虚线
      ctx.beginPath();
      ctx.setLineDash([5, 5]); // 设置虚线样式
      ctx.moveTo(0, mousePosition.y); // 起点：画布最左边，Y 坐标为点击的 Y 坐标
      ctx.lineTo(canvas.width, mousePosition.y); // 终点：画布最右边，Y 坐标不变
      ctx.strokeStyle = 'blue';
      ctx.stroke();
      
      // 显示当前鼠标位置的纵坐标数值
      ctx.setLineDash([]); // 取消虚线，设置为实线
      ctx.fillStyle = "red";
      ctx.font = "30px Arial";
      ctx.textAlign = "left";
      // 将mousePosition.y坐标转换为-1到1的范围
      const normalizedMouseY = 1 - (mousePosition.y - 50) / 450;
      ctx.fillText(`${normalizedMouseY.toFixed(2)}`, 20, mousePosition.y - 10);
    }
    
    // 绘制平滑曲线
    ctx.setLineDash([]); // 取消虚线，设置为实线
    // 包含所有点（包括虚拟校准点），让曲线延伸到所有校准点
    const realPointsForCurve = updatedPointsForDraw;
    if (realPointsForCurve.length > 1) {
      ctx.beginPath();
      const startPoint = realPointsForCurve[0];
      const startCanvasX = startPoint.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
      const startCanvasY = startPoint.y - 50;

      ctx.moveTo(startCanvasX, startCanvasY);

      for (let i = 1; i < realPointsForCurve.length - 1; i++) {
        const p1 = realPointsForCurve[i];
        const p2 = realPointsForCurve[i + 1];

        const x1 = p1.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
        const y1 = p1.y - 50;

        const x2 = p2.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
        const y2 = p2.y - 50;

        // 计算中间的控制点并绘制平滑曲线
        const cp1X = (x1 + x2) / 2;
        const cp1Y = (y1 + y2) / 2;

        // 使用贝塞尔曲线绘制平滑曲线
        ctx.quadraticCurveTo(x1, y1, cp1X, cp1Y);
      }

      const lastPoint = realPointsForCurve[realPointsForCurve.length - 1];
      const lastCanvasX = lastPoint.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
      const lastCanvasY = lastPoint.y - 50;
      ctx.lineTo(lastCanvasX, lastCanvasY);

      ctx.strokeStyle = "blue";
      ctx.lineWidth = 2;
      ctx.stroke();
    }


    // 计算并显示斜率
    const newSlopes = calculateSlopes(realPointsForCurve.length > 0 ? realPointsForCurve : pointsToRender);
    setSlopes(newSlopes);
  };

  // 绘制图形
  const Enddrag = (pointsData = points) => {
    const canvas = canvasRef.current;
    //const mouseY = e.nativeEvent.offsetY;
    const ctx = canvas.getContext("2d");

    // 清空画布
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 绘制坐标系（方式二样式）
    ctx.setLineDash([]); // 取消虚线，设置为实线
    const width = canvas.width;
    const height = canvas.height;
    const leftMargin = 100; // Y轴离左边的距离
    const centerY = height / 2;

    ctx.strokeStyle = 'black';
    ctx.lineWidth = 2;

    // 绘制 Y 轴（靠左侧，带箭头）
    ctx.beginPath();
    ctx.moveTo(leftMargin, height);
    ctx.lineTo(leftMargin, 20); // 轴线到距离顶部20像素处
    ctx.stroke();

    // 绘制Y轴箭头
    ctx.beginPath();
    ctx.moveTo(leftMargin, 20); // 箭头顶点
    ctx.lineTo(leftMargin - 8, 35); // 左侧箭头线
    ctx.lineTo(leftMargin + 8, 35); // 右侧箭头线
    ctx.closePath();
    ctx.fillStyle = 'black';
    ctx.fill();

    // 绘制 X 轴（从Y轴向右延伸）
    ctx.beginPath();
    ctx.moveTo(leftMargin, centerY);
    ctx.lineTo(width, centerY);
    ctx.stroke();

    // 绘制 Y 轴标记和文字
    ctx.fillStyle = 'black';
    ctx.font = '16px Arial';
    ctx.textAlign = 'center';
    
    // 1 (顶部)
    ctx.fillText('1', leftMargin - 25, 50);
    ctx.beginPath();
    ctx.moveTo(leftMargin - 10, centerY - 450);
    ctx.lineTo(leftMargin + 10, centerY - 450);
    ctx.stroke();

    // 0 (中心)
    ctx.fillText('0', leftMargin - 25, centerY + 5);
    ctx.beginPath();
    ctx.moveTo(leftMargin - 10, centerY);
    ctx.lineTo(leftMargin + 10, centerY);
    ctx.stroke();

    // -1 (底部)
    ctx.fillText('-1', leftMargin - 25, height - 50);
    ctx.beginPath();
    ctx.moveTo(leftMargin - 10, centerY + 450);
    ctx.lineTo(leftMargin + 10, centerY + 450);
    ctx.stroke();

    // 在 X 轴右端标记时间轴
    ctx.textAlign = 'center';
    ctx.fillText('时间 →', width - 100, centerY - 20);

    // 添加 Y 轴标签（横着显示在纵轴靠上侧）
    ctx.fillStyle = 'black';
    ctx.font = '32px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('唤醒度', leftMargin + 20, 50);

    // 根据校准点更新点的颜色
    const updatedPoints = generateCalibrationPointsWithData(pointsData);
    
    // 计算实际需要显示的时间范围（包括超出用户绘制的校准点）
    const maxDisplayTime = Math.max(time, ...(calibrationPoints || []));
    
    // 绘制点并标注
    updatedPoints.forEach((point, index) => {
      const canvasX = point.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
      const canvasY = point.y - 50;

      ctx.beginPath();
      ctx.arc(canvasX, canvasY, 10, 0, Math.PI * 2); // 绘制圆点

      // 根据 isGreen 设置点的颜色
      ctx.fillStyle = "red";
      if(point.isGreen)
      {
        ctx.fill();
      }

      // 获取对应点的上区间和下区间坐标（如果存在）
      const upperInterval = upperIntervals[index];
      const lowerInterval = lowerIntervals[index];
    
      // 只有当区间数据存在时才绘制区间线
      if (upperInterval && lowerInterval) {
        // 获取上区间和下区间的y坐标
        const upperY = upperInterval.y - 50; // 偏移调整
        const lowerY = lowerInterval.y - 50; // 偏移调整

        // 绘制竖直线段从上区间到下区间
        ctx.beginPath();
        ctx.moveTo(canvasX, upperY); // 从上区间的y坐标开始
        ctx.lineTo(canvasX, lowerY); // 到下区间的y坐标
        ctx.strokeStyle = '#0080FF'; // 设置线条颜色为荧光黄色
        ctx.lineWidth = 5; // 设置线条宽度
        ctx.stroke();
      }
    });

    // 绘制平滑曲线
    ctx.setLineDash([]); // 取消虚线，设置为实线
    const realPointsForCurve = updatedPoints.filter(point => !point.isVirtual);
    if (realPointsForCurve.length > 1) {
      ctx.beginPath();
      const startPoint = realPointsForCurve[0];
      const startCanvasX = startPoint.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
      const startCanvasY = startPoint.y - 50;

      ctx.moveTo(startCanvasX, startCanvasY);

      for (let i = 1; i < realPointsForCurve.length - 1; i++) {
        const p1 = realPointsForCurve[i];
        const p2 = realPointsForCurve[i + 1];

        const x1 = p1.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
        const y1 = p1.y - 50;

        const x2 = p2.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
        const y2 = p2.y - 50;

        // 计算中间的控制点并绘制平滑曲线
        const cp1X = (x1 + x2) / 2;
        const cp1Y = (y1 + y2) / 2;

        // 使用贝塞尔曲线绘制平滑曲线
        ctx.quadraticCurveTo(x1, y1, cp1X, cp1Y);
      }

      const lastPoint = realPointsForCurve[realPointsForCurve.length - 1];
      const lastCanvasX = lastPoint.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
      const lastCanvasY = lastPoint.y - 50;
      ctx.lineTo(lastCanvasX, lastCanvasY);

      ctx.strokeStyle = "blue";
      ctx.lineWidth = 2;
      ctx.stroke();
    }


    // 计算并显示斜率
    const newSlopes = calculateSlopes(realPointsForCurve.length > 0 ? realPointsForCurve : pointsData);
    setSlopes(newSlopes);
  };

  // 绘制图形
  const InitGraph = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    // 清空画布
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 初始化时同步每个点的上区间和下区间
    const initialUpperIntervals = points.map(point => ({ x: point.x, y: point.y })); // 每个点的上区间为 {x, y} 坐标
    const initialLowerIntervals = points.map(point => ({ x: point.x, y: point.y })); // 每个点的下区间为 {x, y} 坐标
    setUpperIntervals(initialUpperIntervals);
    setLowerIntervals(initialLowerIntervals);

    // 绘制坐标系（方式二样式）
    ctx.setLineDash([]); // 取消虚线，设置为实线
    const width = canvas.width;
    const height = canvas.height;
    const leftMargin = 100; // Y轴离左边的距离
    const centerY = height / 2;

    ctx.strokeStyle = 'black';
    ctx.lineWidth = 2;

    // 绘制 Y 轴（靠左侧，带箭头）
    ctx.beginPath();
    ctx.moveTo(leftMargin, height);
    ctx.lineTo(leftMargin, 20); // 轴线到距离顶部20像素处
    ctx.stroke();

    // 绘制Y轴箭头
    ctx.beginPath();
    ctx.moveTo(leftMargin, 20); // 箭头顶点
    ctx.lineTo(leftMargin - 8, 35); // 左侧箭头线
    ctx.lineTo(leftMargin + 8, 35); // 右侧箭头线
    ctx.closePath();
    ctx.fillStyle = 'black';
    ctx.fill();

    // 绘制 X 轴（从Y轴向右延伸）
    ctx.beginPath();
    ctx.moveTo(leftMargin, centerY);
    ctx.lineTo(width, centerY);
    ctx.stroke();

    // 绘制 Y 轴标记和文字
    ctx.fillStyle = 'black';
    ctx.font = '16px Arial';
    ctx.textAlign = 'center';
    
    // 1 (顶部)
    ctx.fillText('1', leftMargin - 25, 50);
    ctx.beginPath();
    ctx.moveTo(leftMargin - 10, centerY - 450);
    ctx.lineTo(leftMargin + 10, centerY - 450);
    ctx.stroke();

    // 0 (中心)
    ctx.fillText('0', leftMargin - 25, centerY + 5);
    ctx.beginPath();
    ctx.moveTo(leftMargin - 10, centerY);
    ctx.lineTo(leftMargin + 10, centerY);
    ctx.stroke();

    // -1 (底部)
    ctx.fillText('-1', leftMargin - 25, height - 50);
    ctx.beginPath();
    ctx.moveTo(leftMargin - 10, centerY + 450);
    ctx.lineTo(leftMargin + 10, centerY + 450);
    ctx.stroke();

    // 在 X 轴右端标记时间轴
    ctx.textAlign = 'center';
    ctx.fillText('时间 →', width - 100, centerY - 20);

    // 添加 Y 轴标签（横着显示在纵轴靠上侧）
    ctx.fillStyle = 'black';
    ctx.font = '32px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('唤醒度', leftMargin + 20, 50);

    // 计算所有点的斜率变化
/*    const slopes = points.map((point, index) => {
      if (index === 0 || index === points.length - 1) return null; // 第一个和最后一个点没有前后点，不计算
      const prev = points[index - 1];
      const next = points[index + 1];

      const slope1 = (point.y - prev.y) / (point.x - prev.x);
      const slope2 = (next.y - point.y) / (next.x - point.x);

      return { slope1, slope2, product: slope1 * slope2 }; // 返回前后斜率及其乘积
    });

     // 更新点的颜色
    const updatedPoints = points.map((point, index) => {
      const isGreen = Math.abs(slopes[index]?.slope1 - slopes[index]?.slope2) > 50 | slopes[index]?.product < 0 | index == 0 | index == points.length - 1;
      return {
        ...point,
        isGreen: isGreen, // 更新 isGreen 属性
      };
    });
*/
    // 根据校准点更新点的颜色
    const updatedPoints = generateCalibrationPointsWithData(points);

    // 绘制点并标注
    // 计算实际需要显示的时间范围（包括超出用户绘制的校准点）
    const maxDisplayTime = Math.max(time, ...(calibrationPoints || []));
    
    updatedPoints.forEach((point) => {
      const canvasX = point.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始（leftMargin = 100）
      const canvasY = point.y - 50;

      ctx.beginPath();
      ctx.arc(canvasX, canvasY, 10, 0, Math.PI * 2); // 绘制圆点

      // 根据 isGreen 设置点的颜色
      ctx.fillStyle = "red";
      if(point.isGreen)
      {
        ctx.fillStyle = "green"; // 校准点显示为绿色
        ctx.fill();
      }
    });

    // 更新 points 状态，只包含实际绘制的点（排除虚拟点）
    const realPoints = updatedPoints.filter(point => !point.isVirtual);
    setPoints(realPoints);

    // 绘制平滑曲线
    if (points.length > 1) {
      ctx.beginPath();
      const startPoint = points[0];
      const startCanvasX = startPoint.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
      const startCanvasY = startPoint.y - 50;

      ctx.moveTo(startCanvasX, startCanvasY);

      for (let i = 1; i < points.length - 1; i++) {
        const p1 = points[i];
        const p2 = points[i + 1];

        const x1 = p1.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
        const y1 = p1.y - 50;

        const x2 = p2.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
        const y2 = p2.y - 50;

        // 计算中间的控制点并绘制平滑曲线
        const cp1X = (x1 + x2) / 2;
        const cp1Y = (y1 + y2) / 2;

        // 使用贝塞尔曲线绘制平滑曲线
        ctx.quadraticCurveTo(x1, y1, cp1X, cp1Y);
      }

      const lastPoint = points[points.length - 1];
      const lastCanvasX = lastPoint.x * 1600 / maxDisplayTime + 100; // 从 y 轴开始
      const lastCanvasY = lastPoint.y - 50;
      ctx.lineTo(lastCanvasX, lastCanvasY);

      ctx.strokeStyle = "blue";
      ctx.lineWidth = 2;
      ctx.stroke();
    }


    // 计算并显示斜率
   /* const newSlopes = calculateSlopes(points);
    setSlopes(newSlopes);
    */
  };

    // 处理用户输入的 x 值并更新图形
  const handleTimeUpdate = () => {
    if (audioRef.current) {
      const progress = (audioRef.current.currentTime / audioRef.current.duration) * 100;
      setProgress(progress);
    }
  };

  return (
    <div className="track-root">
      <div className="top-controls-spacer">
        <button onClick={InitGraph}>绘制曲线</button>
      </div>
      <canvas
        ref={canvasRef}
        width={1800}
        height={1000}
        style={{ border: '5px solid rgb(184, 184, 184)', borderRadius: '30px' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onContextMenu={handleContextMenu}
      />
    </div>
  );
};

export default MouseTrackComponent;
