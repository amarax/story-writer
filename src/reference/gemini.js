import React, { useState, useEffect, useRef, useCallback, useLayoutEffect } from 'react';
import { 
  GripVertical, Plus, GitBranch, Download, Upload, 
  BookOpen, Type, Trash2, Wand2, Settings, ChevronRight, 
  ChevronLeft, Columns, Layers, Loader2, PanelRightClose, PanelRightOpen,
  Edit2, List, Maximize, Sparkles, X, Network, FileText, AlignLeft, Clock
} from 'lucide-react';

// --- Utility Functions ---
const generateId = () => crypto.randomUUID();

const createNewBlock = (outlineText = '', storyText = '') => ({
  id: generateId(),
  outlineText,
  storyText,
  childrenIds: [],
  activeChildId: null,
});

const DEFAULT_STATE = {
  version: 3,
  title: "Untitled Story",
  rootId: 'root-block',
  blocks: {
    'root-block': { id: 'root-block', outlineText: '', storyText: '', childrenIds: [], activeChildId: null }
  },
  conceptsText: '',
  concepts: {},
  conceptVersions: [],
  guides: { overall: '', chapter: '' },
  timelineOrder: [],
  apiKey: ''
};

const findParent = (childId, currentBlocks) => {
  for (const [id, block] of Object.entries(currentBlocks)) {
    if (block.childrenIds.includes(childId)) return block;
  }
  return null;
};

const getPathTo = (targetId, currentBlocks) => {
   const path = [];
   let currentId = targetId;
   while (currentId) {
     const block = currentBlocks[currentId];
     if (block) path.unshift(block);
     const parent = findParent(currentId, currentBlocks);
     currentId = parent ? parent.id : null;
   }
   return path;
};

// --- Parsers ---
const parseConceptsText = (text) => {
  if (!text) return {};
  const blocks = text.split(/(?=^#\s+)/m).filter(b => b.trim());
  const newConcepts = {};
  
  blocks.forEach((block, index) => {
    const lines = block.split('\n');
    const headerMatch = lines[0].match(/^#\s+(.+)/);
    if (!headerMatch) return;
    
    let nameLine = headerMatch[1].trim();
    const tags = [];
    const tagMatches = block.match(/#[a-zA-Z0-9_-]+/gm); 
    if (tagMatches) tagMatches.forEach(m => tags.push(m.substring(1).trim()));
    const category = tags.length > 0 ? tags[0] : '';
    
    const aliases = [];
    const aliasMatches1 = block.match(/@\[([^\]]+)\]/g);
    if (aliasMatches1) aliasMatches1.forEach(m => aliases.push(m.substring(2, m.length - 1).trim()));
    const aliasMatches2 = block.match(/@([a-zA-Z0-9_-]+)/g);
    if (aliasMatches2) aliasMatches2.forEach(m => aliases.push(m.substring(1).trim()));

    let name = nameLine;
    tags.forEach(t => name = name.replace(`#${t}`, ''));
    aliases.forEach(a => { name = name.replace(`@[${a}]`, ''); name = name.replace(`@${a}`, ''); });
    name = name.trim();
    const id = name.toLowerCase();

    newConcepts[id] = { id, index, name, aliases: [...new Set(aliases)], category, description: block.trim() };
  });
  return newConcepts;
};

const parseDetailedConcepts = (text) => {
    if (!text) return [];
    const blocks = text.split(/(?=^#\s+)/m).filter(b => b.trim());
    return blocks.map((block, index) => {
        const lines = block.split('\n');
        const headerLine = lines[0] || '';
        const hasNewlineAfterHeader = lines.length > 1; 
        
        let rawName = headerLine.replace(/^#\s*/, '').trim();
        const tags = [];
        const tagRegex = /#[a-zA-Z0-9_-]+/g;
        let tagMatch;
        while ((tagMatch = tagRegex.exec(headerLine)) !== null) tags.push(tagMatch[0]);
        
        const aliases = [];
        const aliasBracketRegex = /@\[([^\]\n]+)(\]|$)/g; 
        let match;
        while ((match = aliasBracketRegex.exec(headerLine)) !== null) aliases.push({ text: match[1].trim(), finalized: match[2] === ']' });
        const aliasWordRegex = /@([a-zA-Z0-9_-]+)([\s]|$)/g;
        while ((match = aliasWordRegex.exec(headerLine)) !== null) aliases.push({ text: match[1].trim(), finalized: match[2].length > 0 });

        let cleanName = rawName;
        tags.forEach(t => cleanName = cleanName.replace(t, ''));
        cleanName = cleanName.replace(/@\[[^\]\n]+(\]|$)/g, '');
        cleanName = cleanName.replace(/@[a-zA-Z0-9_-]+/g, '');
        cleanName = cleanName.trim();

        return { index, name: { text: cleanName, finalized: hasNewlineAfterHeader }, aliases: aliases };
    });
};

const getRelevantConceptsPrompt = (textToSearch, conceptsDict) => {
  if (!textToSearch || !conceptsDict) return "";
  const relevantConcepts = new Set();
  
  Object.values(conceptsDict).forEach(c => {
    const phrases = [c.name, ...(c.aliases || [])].filter(p => p && p.trim().length > 2);
    for (const phrase of phrases) {
      const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escapeRegExp(phrase)}\\b`, 'i');
      if (regex.test(textToSearch)) {
        relevantConcepts.add(c);
        break; 
      }
    }
  });

  const contentStr = Array.from(relevantConcepts)
    .filter(c => c.name && c.description)
    .map(c => `- ${c.name}${c.category ? ` (${c.category})` : ''}: ${c.description}`)
    .join('\n');
    
  return contentStr ? `\n\nRelevant Concept Database Reference:\n${contentStr}` : "";
};

const CATEGORY_COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#14b8a6'];
const getCategoryColor = (category) => {
    if (!category) return '#94a3b8';
    const normalized = category.toLowerCase();
    let hash = 0;
    for (let i = 0; i < normalized.length; i++) hash = normalized.charCodeAt(i) + ((hash << 5) - hash);
    return CATEGORY_COLORS[Math.abs(hash) % CATEGORY_COLORS.length];
};

const conceptsSchema = {
  type: "ARRAY",
  description: "A list of any newly introduced characters, locations, items, or lore in the generated text.",
  items: {
    type: "OBJECT",
    properties: {
      name: { type: "STRING" },
      description: { type: "STRING", description: "A brief summary of what this concept is based on the text." },
      category: { type: "STRING", description: "e.g., Character, Location, Item, Lore" }
    }
  }
};

// --- Custom Physics Force Graph ---
const PhysicsGraph = ({ concepts, blocks, onConceptClick }) => {
    const canvasRef = useRef(null);
    const engineRef = useRef({ nodes: [], links: [], animationId: null, dragNode: null, dragStartX: 0, dragStartY: 0, didDragNode: false, width: 0, height: 0, scale: 1, offsetX: 0, offsetY: 0 });

    useEffect(() => {
        const conceptList = Object.values(concepts);
        const nodeMap = {};
        conceptList.forEach(c => {
            const existing = engineRef.current.nodes.find(n => n.id === c.id);
            nodeMap[c.id] = existing ? { ...existing, label: c.name, color: getCategoryColor(c.category) } : { id: c.id, x: Math.random() * 400 - 200, y: Math.random() * 400 - 200, vx: 0, vy: 0, label: c.name, color: getCategoryColor(c.category), radius: 8 };
        });

        const linkWeights = {};
        const addWeight = (id1, id2, w) => {
            if (!id1 || !id2 || id1 === id2 || !nodeMap[id1] || !nodeMap[id2]) return;
            const key = [id1, id2].sort().join('|');
            linkWeights[key] = (linkWeights[key] || 0) + w;
        };

        // Scan Blocks for relationships
        Object.values(blocks).forEach(b => {
            const text = (b.outlineText || '') + ' ' + (b.storyText || '');
            const foundIds = [];
            conceptList.forEach(c => {
                const phrases = [c.name, ...(c.aliases || [])].filter(p => p.length > 2);
                if (phrases.some(p => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text))) foundIds.push(c.id);
            });
            for (let i=0; i<foundIds.length; i++) {
                for(let j=i+1; j<foundIds.length; j++) addWeight(foundIds[i], foundIds[j], 1);
            }
        });

        // Scan Concepts to interlink concepts mentioning each other
        conceptList.forEach(sourceConcept => {
            const text = sourceConcept.description || '';
            const foundIds = [];
            conceptList.forEach(targetConcept => {
                if (sourceConcept.id === targetConcept.id) return;
                const phrases = [targetConcept.name, ...(targetConcept.aliases || [])].filter(p => p.length > 2);
                if (phrases.some(p => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text))) foundIds.push(targetConcept.id);
            });
            foundIds.forEach(targetId => addWeight(sourceConcept.id, targetId, 1));
        });

        const links = Object.entries(linkWeights).map(([key, weight]) => {
            const [source, target] = key.split('|');
            return { source: nodeMap[source], target: nodeMap[target], weight: Math.min(weight, 5) };
        });

        engineRef.current.nodes = Object.values(nodeMap);
        engineRef.current.links = links;

    }, [concepts, blocks]);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        const engine = engineRef.current;

        const resize = () => {
            const rect = canvas.parentElement.getBoundingClientRect();
            canvas.width = rect.width * window.devicePixelRatio;
            canvas.height = rect.height * window.devicePixelRatio;
            engine.width = rect.width;
            engine.height = rect.height;
            ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
        };
        resize();
        window.addEventListener('resize', resize);

        const k = 0.05, damping = 0.85, repulsion = 4000, centerGravity = 0.02;

        const loop = () => {
            ctx.clearRect(0, 0, engine.width, engine.height);
            ctx.save();
            ctx.translate(engine.width / 2 + engine.offsetX, engine.height / 2 + engine.offsetY);
            ctx.scale(engine.scale, engine.scale);

            for (let i = 0; i < engine.nodes.length; i++) {
                const node = engine.nodes[i];
                if (engine.dragNode === node) continue;
                let fx = -node.x * centerGravity, fy = -node.y * centerGravity;
                for (let j = 0; j < engine.nodes.length; j++) {
                    if (i === j) continue;
                    const node2 = engine.nodes[j];
                    const dx = node.x - node2.x, dy = node.y - node2.y;
                    let dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist === 0) dist = 0.1;
                    if (dist < 300) { const force = repulsion / (dist * dist); fx += (dx / dist) * force; fy += (dy / dist) * force; }
                }
                node.vx = (node.vx + fx) * damping; node.vy = (node.vy + fy) * damping;
                node.x += node.vx; node.y += node.vy;
            }

            for (const link of engine.links) {
                const dx = link.target.x - link.source.x, dy = link.target.y - link.source.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const idealDist = 100 - (link.weight * 10);
                const force = (dist - idealDist) * k * link.weight;
                const fx = (dx / dist) * force, fy = (dy / dist) * force;
                if (engine.dragNode !== link.source) { link.source.vx += fx; link.source.vy += fy; }
                if (engine.dragNode !== link.target) { link.target.vx -= fx; link.target.vy -= fy; }
            }

            ctx.lineWidth = 1;
            for (const link of engine.links) {
                ctx.strokeStyle = `rgba(148, 163, 184, ${0.1 + (link.weight * 0.1)})`;
                ctx.beginPath(); ctx.moveTo(link.source.x, link.source.y); ctx.lineTo(link.target.x, link.target.y); ctx.stroke();
            }

            for (const node of engine.nodes) {
                ctx.beginPath(); ctx.arc(node.x, node.y, node.radius, 0, 2 * Math.PI); ctx.fillStyle = node.color; ctx.fill();
                ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
                ctx.fillStyle = '#475569'; ctx.font = '500 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(node.label, node.x, node.y + node.radius + 14);
            }
            ctx.restore();
            engine.animationId = requestAnimationFrame(loop);
        };
        loop();

        let isDragging = false;
        const getMousePos = (e) => {
            const rect = canvas.getBoundingClientRect();
            const clientX = e.touches ? e.touches[0].clientX : e.clientX;
            const clientY = e.touches ? e.touches[0].clientY : e.clientY;
            return { x: (clientX - rect.left - engine.width/2 - engine.offsetX) / engine.scale, y: (clientY - rect.top - engine.height/2 - engine.offsetY) / engine.scale };
        };

        const onDown = (e) => {
            const pos = getMousePos(e);
            engine.dragNode = engine.nodes.find(n => Math.sqrt((n.x - pos.x)**2 + (n.y - pos.y)**2) < n.radius + 10);
            if (!engine.dragNode) {
                isDragging = true;
            } else {
                engine.dragStartX = pos.x;
                engine.dragStartY = pos.y;
                engine.didDragNode = false;
            }
        };
        
        const onMove = (e) => {
            if (engine.dragNode) {
                const pos = getMousePos(e);
                engine.dragNode.x = pos.x; engine.dragNode.y = pos.y;
                engine.dragNode.vx = 0; engine.dragNode.vy = 0;
                if (Math.abs(pos.x - engine.dragStartX) > 5 || Math.abs(pos.y - engine.dragStartY) > 5) {
                    engine.didDragNode = true;
                }
            } else if (isDragging) { 
                engine.offsetX += e.movementX; engine.offsetY += e.movementY; 
            }
        };
        
        const onUp = () => { 
            if (engine.dragNode && !engine.didDragNode && onConceptClick) {
                onConceptClick(engine.dragNode.id);
            }
            engine.dragNode = null; 
            isDragging = false; 
        };

        canvas.addEventListener('pointerdown', onDown);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        
        return () => {
            cancelAnimationFrame(engine.animationId);
            window.removeEventListener('resize', resize);
            canvas.removeEventListener('pointerdown', onDown);
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
    }, []);

    return (
        <div className="w-full h-full relative bg-[#fafafa] overflow-hidden">
             <div className="absolute top-4 left-4 z-10 bg-white/80 backdrop-blur px-3 py-1.5 rounded-full text-xs font-medium text-slate-500 shadow-sm border border-slate-200 pointer-events-none">Interactive Force Graph</div>
             <canvas ref={canvasRef} className="w-full h-full cursor-grab active:cursor-grabbing" style={{ touchAction: 'none' }} />
        </div>
    );
};


// --- Timeline Slider UI ---
const TimelineSlider = ({ events, range, setRange, onReorder }) => {
    const trackRef = useRef(null);

    if (!events || events.length === 0) return null;

    const handleDragStart = (e, index) => { e.dataTransfer.setData('text/plain', index.toString()); };
    const handleDragOver = (e) => { e.preventDefault(); };
    const handleDrop = (e, targetIndex) => {
        e.preventDefault();
        const sourceIndex = parseInt(e.dataTransfer.getData('text/plain'), 10);
        if (sourceIndex !== targetIndex) onReorder(sourceIndex, targetIndex);
    };

    const startDrag = (e, handleIndex) => {
        e.preventDefault();
        const track = trackRef.current;
        if (!track) return;
        
        const onMove = (moveEvent) => {
            const rect = track.getBoundingClientRect();
            const clientX = moveEvent.touches ? moveEvent.touches[0].clientX : moveEvent.clientX;
            let percent = (clientX - rect.left) / rect.width;
            percent = Math.max(0, Math.min(1, percent));
            let newIdx = Math.round(percent * (events.length - 1));
            
            setRange(prev => {
                let next = [...prev];
                next[handleIndex] = newIdx;
                if (next[0] > next[1]) next[handleIndex] = prev[handleIndex]; // Prevent crossing
                return next;
            });
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    return (
        <div className="absolute bottom-0 left-0 right-0 h-16 bg-white/90 backdrop-blur border-t border-slate-200 z-40 flex items-center px-8 shadow-[0_-10px_30px_rgba(0,0,0,0.02)] select-none">
            <div className="flex items-center text-slate-400 mr-4 shrink-0"><Clock size={16} className="mr-1.5"/> <span className="text-xs font-bold uppercase tracking-widest">Timeline</span></div>
            <div className="flex-1 relative h-full flex items-center mx-4" ref={trackRef}>
                <div className="absolute left-0 right-0 h-1.5 bg-slate-200 rounded-full"></div>
                {events.length > 1 && (
                    <div className="absolute h-1.5 bg-blue-500 rounded-full transition-all" style={{ left: `${(range[0] / (events.length - 1)) * 100}%`, width: `${((range[1] - range[0]) / (events.length - 1)) * 100}%` }}></div>
                )}
                
                {events.map((evt, i) => {
                    const percent = events.length > 1 ? (i / (events.length - 1)) * 100 : 50;
                    return (
                        <div key={'tick-'+evt+'-'+i} className="absolute flex flex-col items-center justify-center transform -translate-x-1/2 group z-10" style={{ left: `${percent}%`, top: '50%', marginTop: '-8px' }}>
                            <div className="w-2 h-2 rounded-full bg-slate-300 group-hover:bg-blue-400 transition-colors cursor-pointer" onClick={() => {
                                if (Math.abs(i - range[0]) < Math.abs(i - range[1])) setRange([i, range[1]]);
                                else setRange([range[0], i]);
                            }} />
                            <div draggable onDragStart={(e) => handleDragStart(e, i)} onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, i)} className="absolute top-6 whitespace-nowrap text-xs font-medium text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity bg-white px-2 py-1 rounded shadow border border-slate-200 cursor-grab active:cursor-grabbing">
                                {evt}
                            </div>
                        </div>
                    );
                })}

                {events.length > 0 && [0, 1].map(handleIndex => {
                    const idx = range[handleIndex];
                    const percent = events.length > 1 ? (idx / (events.length - 1)) * 100 : 50;
                    return (
                        <div key={'thumb-'+handleIndex} onPointerDown={(e) => startDrag(e, handleIndex)} className="absolute w-5 h-5 bg-white border-2 border-blue-600 rounded-full shadow-md transform -translate-x-1/2 -translate-y-1/2 cursor-ew-resize z-20 hover:scale-110 active:scale-95 transition-transform" style={{ left: `${percent}%`, top: '50%' }} />
                    );
                })}
            </div>
            {(range[0] !== 0 || range[1] !== events.length - 1) && (
                <button onClick={() => setRange([0, events.length - 1])} className="ml-4 text-xs font-medium text-blue-600 hover:bg-blue-50 px-2 py-1 rounded">Reset</button>
            )}
        </div>
    );
};

// --- Single Editable Reconciler Engine ---
const DualColumnEditor = ({ activePath, onBlocksUpdate, concepts, showOutlines, onConceptClick, onAIRequest, onAppendBlock, generatingState, visibleBlockIds, isCtrlPressed }) => {
    const outlineRef = useRef(null);
    const storyRef = useRef(null);
    const isInternalUpdate = useRef(false);
    const [blockHeights, setBlockHeights] = useState({});
    const [activeHover, setActiveHover] = useState({ id: null, col: null });
    const [generateCount, setGenerateCount] = useState(3);
    const prevActivePathRef = useRef(null);
    
    const stateRef = useRef({ prevIds: [], isSyncing: false });

    useLayoutEffect(() => {
        const currentPathString = JSON.stringify(activePath.map(b => ({id: b.id, outlineText: b.outlineText, storyText: b.storyText})));
        if (isInternalUpdate.current) { isInternalUpdate.current = false; prevActivePathRef.current = currentPathString; return; }
        if (prevActivePathRef.current === currentPathString) return;
        prevActivePathRef.current = currentPathString;

        const renderToDOM = (container, blocks, field) => {
            if (!container) return;
            container.innerHTML = '';
            blocks.forEach(b => {
                const div = document.createElement('div');
                div.setAttribute('data-id', b.id);
                div.className = `editor-block ${visibleBlockIds.has(b.id) ? '' : '!hidden'}`;
                div.innerHTML = b[field] ? b[field].replace(/\n/g, '<br>') : '<br>';
                container.appendChild(div);
            });
        };

        renderToDOM(outlineRef.current, activePath, 'outlineText');
        renderToDOM(storyRef.current, activePath, 'storyText');
        
        stateRef.current.prevIds = activePath.map(b => b.id);
        syncHeights(); 
    }, [activePath, visibleBlockIds]);

    const syncHeights = useCallback(() => {
        if (!outlineRef.current || !storyRef.current) return;
        const outlineNodes = Array.from(outlineRef.current.children);
        const storyNodes = Array.from(storyRef.current.children);
        
        outlineNodes.forEach(n => { n.style.minHeight = '0px'; n.style.height = 'auto'; });
        storyNodes.forEach(n => { n.style.minHeight = '0px'; n.style.height = 'auto'; });
        
        const newHeights = {};
        const maxHeights = outlineNodes.map((oNode, i) => {
            if (!visibleBlockIds.has(oNode.getAttribute('data-id'))) return 0;
            const sNode = storyNodes[i];
            const h = Math.max(oNode.offsetHeight, sNode ? sNode.offsetHeight : 0);
            newHeights[oNode.getAttribute('data-id')] = h;
            return h;
        });
        
        outlineNodes.forEach((n, i) => { if(visibleBlockIds.has(n.getAttribute('data-id'))) n.style.minHeight = `${maxHeights[i]}px`; });
        storyNodes.forEach((n, i) => { if(n && visibleBlockIds.has(n.getAttribute('data-id'))) n.style.minHeight = `${maxHeights[i]}px`; });
        
        setBlockHeights(prev => JSON.stringify(prev) !== JSON.stringify(newHeights) ? newHeights : prev);
    }, [visibleBlockIds]);

    useEffect(() => {
        const ro = new ResizeObserver(() => requestAnimationFrame(syncHeights));
        if (outlineRef.current) ro.observe(outlineRef.current);
        if (storyRef.current) ro.observe(storyRef.current);
        return () => ro.disconnect();
    }, [syncHeights]);

    const handleInteraction = useCallback((e) => {
        const block = e.target.closest('.editor-block') || e.target.closest('[data-id]');
        if (block) {
            const id = block.getAttribute('data-id');
            const colWrap = e.target.closest('[data-col]');
            const col = colWrap ? colWrap.getAttribute('data-col') : null;
            if (id && col && (activeHover.id !== id || activeHover.col !== col)) {
                setActiveHover({ id, col });
            }
        }
    }, [activeHover]);

    const extractText = (el) => {
        if (!el || el.innerHTML === '<br>' || el.innerHTML === '<br/>') return '';
        let text = el.innerText;
        if (text === '\n') return '';
        return text.replace(/\n$/, ''); 
    };

    const handleInput = (e, isOutlineDriving) => {
        if (stateRef.current.isSyncing) return;
        stateRef.current.isSyncing = true;

        const driverRef = isOutlineDriving ? outlineRef : storyRef;
        const followerRef = isOutlineDriving ? storyRef : outlineRef;
        
        if (driverRef.current.children.length === 0) {
            const newId = generateId();
            driverRef.current.innerHTML = `<div data-id="${newId}" class="editor-block"><br></div>`;
            followerRef.current.innerHTML = `<div data-id="${newId}" class="editor-block"><br></div>`;
            stateRef.current.prevIds = [newId];
            stateRef.current.isSyncing = false;
            
            isInternalUpdate.current = true;
            onBlocksUpdate([{ id: newId, outline: '', story: '' }]);
            requestAnimationFrame(syncHeights);
            return;
        }

        const driverNodes = Array.from(driverRef.current.children);
        let prevIds = stateRef.current.prevIds;
        let newIds = [];

        driverNodes.forEach((node, index) => {
            let id = node.getAttribute('data-id');
            if (!id || newIds.includes(id)) {
                id = generateId();
                node.setAttribute('data-id', id);

                const newFollowerNode = document.createElement('div');
                newFollowerNode.setAttribute('data-id', id);
                newFollowerNode.className = 'editor-block';
                newFollowerNode.innerHTML = '<br>';
                
                if (index === 0) followerRef.current.prepend(newFollowerNode);
                else if (index < followerRef.current.children.length) followerRef.current.insertBefore(newFollowerNode, followerRef.current.children[index]);
                else followerRef.current.appendChild(newFollowerNode);
            }
            newIds.push(id);
        });

        const missingIds = prevIds.filter(id => !newIds.includes(id));
        if (missingIds.length > 0) {
            missingIds.forEach(id => {
                const nodeToRemove = followerRef.current.querySelector(`[data-id="${id}"]`);
                if (nodeToRemove) {
                    const prevSibling = nodeToRemove.previousElementSibling;
                    if (prevSibling) {
                        let contentToMerge = nodeToRemove.innerHTML;
                        if (contentToMerge !== '<br>' && contentToMerge !== '') {
                            if (prevSibling.innerHTML.endsWith('<br>')) prevSibling.innerHTML = prevSibling.innerHTML.slice(0, -4);
                            prevSibling.innerHTML += '&nbsp;' + contentToMerge; 
                        }
                    }
                    nodeToRemove.remove();
                }
            });
        }

        stateRef.current.prevIds = newIds;
        stateRef.current.isSyncing = false;
        requestAnimationFrame(syncHeights);

        isInternalUpdate.current = true;
        const newBlocksArray = Array.from(outlineRef.current.children).map(node => {
            const id = node.getAttribute('data-id');
            const storyNode = storyRef.current.querySelector(`[data-id="${id}"]`);
            return { id, outline: extractText(node), story: extractText(storyNode) };
        });
        onBlocksUpdate(newBlocksArray);
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter') {
            const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
            if (!isTouch) {
                if (e.shiftKey) { e.preventDefault(); document.execCommand('insertLineBreak'); }
            } else {
                const selection = window.getSelection();
                if (!selection.rangeCount) return;
                const range = selection.getRangeAt(0);
                const currentBlock = range.startContainer.nodeType === 3 ? range.startContainer.parentElement.closest('.editor-block') : range.startContainer.closest('.editor-block');
                if (!currentBlock) return;
                const preCaretRange = range.cloneRange();
                preCaretRange.selectNodeContents(currentBlock);
                preCaretRange.setEnd(range.startContainer, range.startOffset);
                const textBefore = preCaretRange.toString();
                const isEmptyLine = currentBlock.innerText.trim() === '' || textBefore === '' || textBefore.endsWith('\n');
                if (isEmptyLine) return; 
                else { e.preventDefault(); document.execCommand('insertLineBreak'); }
            }
        }
    };

    const isOutlineEmpty = activePath.every(b => !b.outlineText?.trim());
    const isStoryEmpty = activePath.every(b => !b.storyText?.trim());
    const isLastBlockEmpty = activePath.length > 0 && !activePath[activePath.length - 1].outlineText && !activePath[activePath.length - 1].storyText;
    const outlineLoaders = ['outline', 'multiple-outlines', 'both', 'rewrite-outline', 'expand-outline'];
    const storyLoaders = ['story', 'both', 'rewrite-story'];

    return (
        <div className={`flex-1 grid w-full relative content-start pb-64 ${showOutlines ? 'grid-cols-[85vw_100vw] md:grid-cols-[minmax(250px,1fr)_2fr]' : 'grid-cols-[100vw] md:grid-cols-1'}`} onMouseOver={handleInteraction} onFocusCapture={handleInteraction} onMouseLeave={() => setActiveHover({ id: null, col: null })}>
            <style dangerouslySetInnerHTML={{__html: `
                .editor-block { padding: 1rem 1.5rem; min-height: 2em; outline: none; word-break: break-word; }
                @media (min-width: 768px) { .editor-block { padding: 0.5rem 3rem; } }
            `}} />

            {showOutlines && ( <div className="absolute top-0 bottom-0 w-px bg-slate-200 hidden md:block z-0 pointer-events-none" style={{ left: 'max(250px, 33.333333%)' }}></div> )}

            {/* --- OUTLINE COLUMN --- */}
            {showOutlines && (
                <>
                    <div className="col-start-1 row-start-1 pointer-events-none flex flex-col z-10" data-col="outline">
                        {activePath.filter(b => visibleBlockIds.has(b.id)).map((b, index) => (
                            <div key={b.id} data-id={b.id} style={{ height: blockHeights[b.id] }} className="relative px-6 md:px-12 py-4 md:py-2 font-sans text-[16px] md:text-sm leading-relaxed pointer-events-none">
                                <div className="absolute inset-0 pointer-events-none z-50">
                                    <div className="sticky top-[60px] md:top-[72px] flex justify-end w-full pointer-events-none h-0">
                                        <div className={`absolute right-4 bottom-0 mb-1 pointer-events-auto flex items-center gap-1 bg-white shadow-sm border border-slate-200 rounded p-1 transition-opacity duration-200 ${activeHover.id === b.id && activeHover.col === 'outline' ? 'opacity-100' : 'opacity-0'}`}>
                                            {b.outlineText ? (
                                                <>
                                                    <button onClick={() => onAIRequest(b.id, 'rewrite-outline')} className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded" title="Rewrite Outline in-place"><Edit2 size={15}/></button>
                                                    <button onClick={() => onAIRequest(b.id, 'expand-outline')} className="p-1 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded" title="Expand into sequence"><Maximize size={15}/></button>
                                                    <button onClick={() => onAIRequest(b.id, 'regenerate-outline')} className="p-1 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded" title="Branch Sequence"><GitBranch size={15}/></button>
                                                </>
                                            ) : (
                                                <button onWheel={(e) => { e.preventDefault(); setGenerateCount(c => Math.max(1, Math.min(10, c + (e.deltaY > 0 ? -1 : 1)))); }} onClick={() => onAIRequest(b.id, 'multiple-outlines', false, generateCount)} className="text-xs font-medium text-purple-600 hover:bg-purple-50 px-2 py-0.5 rounded cursor-ns-resize" title="Scroll to change count">Generate {generateCount}</button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div className="absolute inset-0 px-6 md:px-12 py-4 md:py-2 text-transparent break-words">
                                    {b.outlineText ? renderHighlightedText(b.outlineText, concepts, onConceptClick, isCtrlPressed) : (isOutlineEmpty && index === 0 ? <span className="text-slate-400 italic">Add outline...</span> : null)}
                                </div>
                                {generatingState.ids.includes(b.id) && outlineLoaders.includes(generatingState.type) && (<div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-30 flex items-center justify-center rounded-md pointer-events-none"><Loader2 className="animate-spin text-purple-500" size={20} /></div>)}
                            </div>
                        ))}
                        {!isLastBlockEmpty && activePath.length > 0 && generatingState.ids.length === 0 && (
                            <div className="relative group/ghost px-6 md:px-12 py-4 md:py-2 opacity-40 hover:opacity-100 transition-opacity mt-4 pointer-events-auto cursor-text" onClick={() => onAppendBlock('outline')}>
                                <span className="text-slate-400 italic text-[16px] md:text-sm">Add outline...</span>
                                <div className="absolute right-4 bottom-full mb-1 opacity-0 group-hover/ghost:opacity-100 transition-opacity">
                                    <button onWheel={(e) => { e.preventDefault(); setGenerateCount(c => Math.max(1, Math.min(10, c + (e.deltaY > 0 ? -1 : 1)))); }} onClick={(e) => { e.stopPropagation(); onAIRequest(activePath[activePath.length-1].id, 'multiple-outlines', true, generateCount); }} className="text-xs font-medium text-purple-600 px-2 py-1 bg-white rounded shadow-sm border border-slate-200 cursor-ns-resize" title="Scroll to change count">Gen {generateCount} Outlines</button>
                                </div>
                            </div>
                        )}
                    </div>
                    <div ref={outlineRef} data-col="outline" contentEditable suppressContentEditableWarning onInput={(e) => handleInput(e, true)} onKeyDown={handleKeyDown} className="col-start-1 row-start-1 outline-none font-sans text-[16px] md:text-sm leading-relaxed z-0 whitespace-pre-wrap selection:bg-blue-200/50 text-slate-600 border-r border-slate-100 md:border-transparent" />
                </>
            )}

            {/* --- STORY COLUMN --- */}
            <div className={`${showOutlines ? 'col-start-2' : 'col-start-1'} row-start-1 pointer-events-none flex flex-col z-10`} data-col="story">
                {activePath.filter(b => visibleBlockIds.has(b.id)).map((b, index) => (
                    <div key={b.id} data-id={b.id} style={{ height: blockHeights[b.id] }} className="relative px-6 md:px-12 py-4 md:py-2 font-serif text-[17px] md:text-lg leading-relaxed pointer-events-none">
                        <div className="absolute inset-0 pointer-events-none z-50">
                            <div className="sticky top-[60px] md:top-[72px] flex justify-end w-full pointer-events-none h-0">
                                <div className={`absolute right-4 bottom-0 mb-1 pointer-events-auto flex items-center gap-1 bg-white shadow-sm border border-slate-200 rounded p-1 transition-opacity duration-200 ${activeHover.id === b.id && activeHover.col === 'story' ? 'opacity-100' : 'opacity-0'}`}>
                                    {b.storyText ? (
                                        <>
                                            <button onClick={() => onAIRequest(b.id, 'rewrite-story')} className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded"><Edit2 size={15}/></button>
                                            <button onClick={() => onAIRequest(b.id, 'regenerate-story')} className="p-1 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded"><GitBranch size={15}/></button>
                                        </>
                                    ) : (
                                        <button onClick={() => onAIRequest(b.id, 'fill-missing-stories')} className="flex items-center gap-1 text-xs font-medium font-sans text-purple-600 hover:bg-purple-50 px-2 py-0.5 rounded"><Wand2 size={14} /> Fill To Here</button>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="absolute inset-0 px-6 md:px-12 py-4 md:py-2 text-transparent">{!b.storyText && isStoryEmpty && index === 0 && <span className="text-slate-400">Write your story...</span>}</div>
                        {generatingState.ids.includes(b.id) && storyLoaders.includes(generatingState.type) && (<div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-30 flex items-center justify-center rounded-md pointer-events-none"><Loader2 className="animate-spin text-purple-500" size={24} /></div>)}
                    </div>
                ))}
                {!isLastBlockEmpty && activePath.length > 0 && generatingState.ids.length === 0 && (
                    <div className="relative group/ghost px-6 md:px-12 py-4 md:py-2 opacity-40 hover:opacity-100 transition-opacity mt-4 pointer-events-auto cursor-text" onClick={() => onAppendBlock('story')}>
                        <div className="absolute right-4 bottom-full mb-1 opacity-0 group-hover/ghost:opacity-100 transition-opacity">
                            <button onClick={(e) => { e.stopPropagation(); onAIRequest(activePath[activePath.length-1].id, 'wand', true); }} className="flex items-center gap-1 text-xs font-medium text-purple-600 px-2 py-1 bg-white rounded shadow-sm border border-slate-200"><Wand2 size={12} /> Gen Next</button>
                        </div>
                    </div>
                )}
            </div>
            <div ref={storyRef} data-col="story" contentEditable suppressContentEditableWarning onInput={(e) => handleInput(e, false)} onKeyDown={handleKeyDown} className={`${showOutlines ? 'col-start-2' : 'col-start-1'} row-start-1 outline-none font-serif text-[17px] md:text-lg leading-relaxed z-0 whitespace-pre-wrap selection:bg-blue-200/50 text-slate-900`} />
        </div>
    );
};

// --- Main App Component ---
export default function StoryWriterApp() {
  const [projectData, setProjectData] = useState(DEFAULT_STATE);
  const [mainView, setMainView] = useState('story');
  const [activeTab, setActiveTab] = useState('concepts'); 
  const [generatingState, setGeneratingState] = useState({ ids: [], type: null }); 
  const [isReviewingConcepts, setIsReviewingConcepts] = useState(false);
  const [showOutlines, setShowOutlines] = useState(true);
  const [isPanelOpen, setIsPanelOpen] = useState(true);
  const [timeRange, setTimeRange] = useState([0, 0]);
  const [toast, setToast] = useState(null);
  
  const [conceptFilter, setConceptFilter] = useState('');
  const [hiddenConceptsText, setHiddenConceptsText] = useState('');
  const [visibleConceptsText, setVisibleConceptsText] = useState('');
  const isUserTypingConcept = useRef(false);
  const [isCtrlPressed, setIsCtrlPressed] = useState(false);

  const [viewingConceptVersion, setViewingConceptVersion] = useState(null);
  const [recentReviewChanges, setRecentReviewChanges] = useState(null);
  const conceptsTextareaRef = useRef(null);
  const detailedConceptsRef = useRef([]);

  const showToast = (msg) => {
      setToast(msg);
      setTimeout(() => setToast(null), 4000);
  };

  // Safe API generator with error throws
  async function generateAIResponseSafe(promptText, systemPrompt, responseSchema) {
      const apiKey = projectData.apiKey || ""; // Fallback to empty string for auto-population
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`;
      const payload = { contents: [{ parts: [{ text: promptText }] }], systemInstruction: { parts: [{ text: systemPrompt }] }, generationConfig: { responseMimeType: "application/json", responseSchema: responseSchema } };
      let retries = 3, delay = 1000;
      let lastError = "Failed to connect to AI.";
      for (let i = 0; i < retries; i++) {
          try {
              const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
              if (!response.ok) { const errText = await response.text(); throw new Error(`API Error ${response.status}: ${errText.substring(0, 40)}...`); }
              const data = await response.json();
              const textResponse = data.candidates?.[0]?.content?.parts?.[0]?.text;
              if (!textResponse) throw new Error("Empty response from AI.");
              return JSON.parse(textResponse);
          } catch (err) { lastError = err.message; if (i === retries - 1) return { error: lastError }; await new Promise(r => setTimeout(r, delay)); delay *= 2; }
      }
      return { error: lastError };
  }

  useEffect(() => {
    const saved = localStorage.getItem('storyWriterProject');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (typeof parsed.conceptsText !== 'string') {
            parsed.conceptsText = Object.values(parsed.concepts || {}).map(c => `# ${c.name}\n${c.description || ''}`).join('\n\n');
            parsed.concepts = parseConceptsText(parsed.conceptsText);
        }
        if (!parsed.conceptVersions) parsed.conceptVersions = [];
        if (!parsed.timelineOrder) parsed.timelineOrder = [];
        setProjectData(parsed);
        detailedConceptsRef.current = parseDetailedConcepts(parsed.conceptsText);
        if (parsed.timelineOrder.length > 0) setTimeRange([0, parsed.timelineOrder.length - 1]);
      } catch (e) {}
    }
  }, []);

  // Global CTRL Key Listener for Navigation Hooks
  useEffect(() => {
    const handleKeyDown = (e) => { if (e.key === 'Control' || e.key === 'Meta') setIsCtrlPressed(true); };
    const handleKeyUp = (e) => { if (e.key === 'Control' || e.key === 'Meta') setIsCtrlPressed(false); };
    const handleBlur = () => setIsCtrlPressed(false); // Reset on tab switch

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
        window.removeEventListener('blur', handleBlur);
    };
  }, []);

  useEffect(() => { localStorage.setItem('storyWriterProject', JSON.stringify(projectData)); }, [projectData]);
  useEffect(() => { if (!isUserTypingConcept.current) detailedConceptsRef.current = parseDetailedConcepts(projectData.conceptsText); }, [projectData.conceptsText]);
  useEffect(() => { if (window.innerWidth < 768) setIsPanelOpen(false); }, []);

  const getActivePath = useCallback(() => {
    const path = []; let currentId = projectData.rootId;
    while (currentId && projectData.blocks[currentId]) {
      const block = projectData.blocks[currentId]; path.push(block);
      currentId = block.activeChildId || block.childrenIds[0];
    }
    return path;
  }, [projectData]);

  const activePath = getActivePath();

  // --- Timeline Extraction Engine ---
  useEffect(() => {
      if (isUserTypingConcept.current) return;
      const discoveredEvents = new Set(projectData.timelineOrder);
      const markerRegex = /(?:^|\n)\s*~\s*(.+)$/gm;
      let orderChanged = false;

      activePath.forEach(b => {
          let match;
          while ((match = markerRegex.exec(b.outlineText || '')) !== null) { const label = match[1].trim(); if (!discoveredEvents.has(label)) { discoveredEvents.add(label); orderChanged = true; } }
      });
      let match;
      while ((match = markerRegex.exec(projectData.conceptsText || '')) !== null) {
          const label = match[1].trim(); if (!discoveredEvents.has(label)) { discoveredEvents.add(label); orderChanged = true; }
      }

      if (orderChanged) {
          const newOrder = Array.from(discoveredEvents);
          setProjectData(prev => ({ ...prev, timelineOrder: newOrder }));
          setTimeRange(prev => [prev[0], newOrder.length - 1]);
      }
  }, [activePath, projectData.conceptsText, projectData.timelineOrder]);

  const isTimeRangeActive = projectData.timelineOrder.length > 1 && (timeRange[0] !== 0 || timeRange[1] !== projectData.timelineOrder.length - 1);
  const visibleBlockIds = React.useMemo(() => {
      const visible = new Set();
      let currentEventIdx = -1; 
      activePath.forEach(b => {
          const matches = [...(b.outlineText || '').matchAll(/(?:^|\n)\s*~\s*(.+)$/gm)];
          if (matches.length > 0) {
              const label = matches[matches.length - 1][1].trim();
              currentEventIdx = projectData.timelineOrder.indexOf(label);
          }
          if (currentEventIdx === -1 || !isTimeRangeActive || (currentEventIdx >= timeRange[0] && currentEventIdx <= timeRange[1])) visible.add(b.id);
      });
      return visible;
  }, [activePath, projectData.timelineOrder, timeRange, isTimeRangeActive]);

  const filteredConceptsText = React.useMemo(() => {
      if (!isTimeRangeActive) return null;
      let filteredText = "";
      const blocks = (projectData.conceptsText || '').split(/(?=^#\s+)/m);
      blocks.forEach(block => {
          if (!block.trim()) return;
          const chunks = block.split(/(?=(?:^|\n)\s*~\s+.+$)/m);
          let blockHasVisibleContent = false;
          let compiledBlock = chunks[0]; 
          if (chunks[0].trim().replace(/^#.+/, '').trim()) blockHasVisibleContent = true;

          for (let i = 1; i < chunks.length; i++) {
              const match = chunks[i].match(/(?:^|\n)\s*~\s*(.+)$/m);
              if (match) {
                  const idx = projectData.timelineOrder.indexOf(match[1].trim());
                  if (idx >= timeRange[0] && idx <= timeRange[1]) { compiledBlock += chunks[i]; blockHasVisibleContent = true; }
              }
          }
          if (blockHasVisibleContent) filteredText += compiledBlock;
      });
      return filteredText;
  }, [projectData.conceptsText, projectData.timelineOrder, timeRange, isTimeRangeActive]);

  useEffect(() => {
    if (isUserTypingConcept.current) return;
    const baseText = isTimeRangeActive ? filteredConceptsText : (viewingConceptVersion ? projectData.conceptVersions?.find(v => v.id === viewingConceptVersion)?.text || '' : projectData.conceptsText || '');
    const lowerFilter = conceptFilter.toLowerCase();
    if (!lowerFilter) { setVisibleConceptsText(baseText); setHiddenConceptsText(''); } 
    else {
       const blocks = baseText.split(/(?=^#\s+)/m).filter(b => b.trim());
       const visible = [], hidden = [];
       blocks.forEach(b => b.toLowerCase().includes(lowerFilter) ? visible.push(b.trimEnd()) : hidden.push(b.trimEnd()));
       setVisibleConceptsText(visible.join('\n\n')); setHiddenConceptsText(hidden.join('\n\n'));
    }
  }, [conceptFilter, projectData.conceptsText, viewingConceptVersion, projectData.conceptVersions, isTimeRangeActive, filteredConceptsText]);

  useEffect(() => {
    if (conceptsTextareaRef.current && activeTab === 'concepts') {
      conceptsTextareaRef.current.style.height = '0px'; conceptsTextareaRef.current.style.height = `${Math.max(conceptsTextareaRef.current.scrollHeight, 300)}px`;
    }
  }, [visibleConceptsText, activeTab, isPanelOpen]);

  const handleConceptsChange = (e) => {
    if (viewingConceptVersion || isTimeRangeActive) return; 
    isUserTypingConcept.current = true;
    
    const textarea = e.target;
    let cursorStart = textarea.selectionStart;
    let cursorEnd = textarea.selectionEnd;

    let newVisibleText = textarea.value;
    let newGlobalText = conceptFilter ? newVisibleText + (hiddenConceptsText ? '\n\n' + hiddenConceptsText : '') : newVisibleText;
    
    const oldDetailed = detailedConceptsRef.current;
    const newDetailed = parseDetailedConcepts(newGlobalText);
    const renames = [];

    if (oldDetailed.length === newDetailed.length) {
        for (let i = 0; i < oldDetailed.length; i++) {
            const oldC = oldDetailed[i]; const newC = newDetailed[i];
            if (oldC.name.finalized) { newC.name.finalized = true; if (oldC.name.text !== newC.name.text && oldC.name.text.length > 0 && newC.name.text.length > 0) renames.push({ old: oldC.name.text, new: newC.name.text }); }
            if (oldC.aliases.length === newC.aliases.length) {
                for (let j = 0; j < oldC.aliases.length; j++) {
                    const oldA = oldC.aliases[j]; const newA = newC.aliases[j];
                    if (oldA.finalized) { newA.finalized = true; if (oldA.text !== newA.text && oldA.text.length > 0 && newA.text.length > 0) renames.push({ old: oldA.text, new: newA.text }); }
                }
            }
        }
    }

    let updatedVisibleText = newVisibleText;
    let updatedGlobalText = newGlobalText;
    let newBlocks = { ...projectData.blocks };
    let blocksChanged = false;

    if (renames.length > 0) {
        const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const visibleLines = newVisibleText.split('\n');
        const activeLineIndex = newVisibleText.substring(0, cursorStart).split('\n').length - 1;
        let cursorShift = 0;

        const processLinesArray = (linesArray, isActiveArray = false) => {
            return linesArray.map((line, i) => {
                if (isActiveArray && i === activeLineIndex) return line; 
                let newLine = line;
                renames.forEach(({old: oldText, new: newText}) => { const regex = new RegExp(`\\b${escapeRegExp(oldText)}\\b`, 'g'); newLine = newLine.replace(regex, newText); });
                if (isActiveArray && i < activeLineIndex) cursorShift += (newLine.length - line.length); 
                return newLine;
            });
        };

        const updatedVisibleLines = processLinesArray(visibleLines, true);
        updatedVisibleText = updatedVisibleLines.join('\n');
        cursorStart += cursorShift; cursorEnd += cursorShift;
        
        let updatedHiddenText = hiddenConceptsText;
        if (hiddenConceptsText) { const hiddenLines = hiddenConceptsText.split('\n'); updatedHiddenText = processLinesArray(hiddenLines, false).join('\n'); }
        updatedGlobalText = conceptFilter ? updatedVisibleText + (updatedHiddenText ? '\n\n' + updatedHiddenText : '') : updatedVisibleText;

        Object.keys(newBlocks).forEach(key => {
            const block = newBlocks[key];
            let changed = false; let newOutline = block.outlineText; let newStory = block.storyText;
            renames.forEach(({old: oldText, new: newText}) => {
                const regex = new RegExp(`\\b${escapeRegExp(oldText)}\\b`, 'g');
                if (newOutline) { const replaced = newOutline.replace(regex, newText); if (replaced !== newOutline) { newOutline = replaced; changed = true; } }
                if (newStory) { const replaced = newStory.replace(regex, newText); if (replaced !== newStory) { newStory = replaced; changed = true; } }
            });
            if (changed) { newBlocks[key] = { ...block, outlineText: newOutline, storyText: newStory }; blocksChanged = true; }
        });
        
        detailedConceptsRef.current = parseDetailedConcepts(updatedGlobalText);
        if (conceptFilter && updatedHiddenText !== hiddenConceptsText) setHiddenConceptsText(updatedHiddenText);
    } else {
        detailedConceptsRef.current = newDetailed;
    }

    setVisibleConceptsText(updatedVisibleText);
    setProjectData(prev => ({ ...prev, conceptsText: updatedGlobalText, concepts: parseConceptsText(updatedGlobalText), ...(blocksChanged ? { blocks: newBlocks } : {}) }));
    
    setTimeout(() => { 
        if (renames.length > 0 && conceptsTextareaRef.current) conceptsTextareaRef.current.setSelectionRange(cursorStart, cursorEnd);
        isUserTypingConcept.current = false; 
    }, 0);
  };

  const updateBlocksFromEditor = (newBlocksArray) => {
      setProjectData(prev => {
          const newBlocks = { ...prev.blocks };
          newBlocksArray.forEach(b => {
              if (!newBlocks[b.id]) { newBlocks[b.id] = createNewBlock(b.outline, b.story); newBlocks[b.id].id = b.id; } 
              else { newBlocks[b.id].outlineText = b.outline; newBlocks[b.id].storyText = b.story; }
          });
          for (let i = 0; i < newBlocksArray.length - 1; i++) {
              const curr = newBlocks[newBlocksArray[i].id]; const nextId = newBlocksArray[i+1].id;
              if (!curr.childrenIds.includes(nextId)) curr.childrenIds = [nextId, ...curr.childrenIds.filter(id => id !== nextId)];
              curr.activeChildId = nextId;
          }
          if (newBlocksArray.length > 0) {
              const lastId = newBlocksArray[newBlocksArray.length - 1].id;
              if (activePath.findIndex(p => p.id === lastId) === activePath.length - 1) { newBlocks[lastId].activeChildId = null; newBlocks[lastId].childrenIds = []; }
          }
          return { ...prev, blocks: newBlocks };
      });
  };

  const handleAppendNewBlock = (fieldToFocus = 'story') => {
      const lastBlock = activePath[activePath.length - 1];
      if (!lastBlock) return;
      const newId = generateId();
      setProjectData(prev => {
          const newBlocks = { ...prev.blocks };
          newBlocks[newId] = createNewBlock(); newBlocks[newId].id = newId;
          newBlocks[lastBlock.id].childrenIds = [newId]; newBlocks[lastBlock.id].activeChildId = newId;
          return { ...prev, blocks: newBlocks };
      });
      setTimeout(() => {
          const container = document.querySelector(fieldToFocus === 'outline' ? '[data-col="outline"]' : '[data-col="story"]');
          if (container && container.lastChild) {
              const range = document.createRange(); const sel = window.getSelection();
              range.setStart(container.lastChild, 0); range.collapse(true);
              sel.removeAllRanges(); sel.addRange(range); container.focus();
          }
      }, 50);
  };

  const handleConceptClick = (conceptId) => {
    // Force reset all filters ensuring the target concept becomes accessible
    setConceptFilter('');
    setViewingConceptVersion(null);
    if (projectData.timelineOrder && projectData.timelineOrder.length > 0) {
        setTimeRange([0, projectData.timelineOrder.length - 1]);
    }

    const jumpToConcept = () => {
      setActiveTab('concepts'); 
      setTimeout(() => {
        const textarea = conceptsTextareaRef.current;
        const concept = projectData.concepts[conceptId];
        
        if (textarea && concept) {
            const el = document.getElementById(`concept-${conceptId}`);
            if (el) {
                const container = textarea.parentElement.parentElement;
                container.scrollTo({ top: el.offsetTop - 50, behavior: 'smooth' });
            }
            
            textarea.focus();
            const text = textarea.value;
            const searchStr = `# ${concept.name}`;
            const idx = text.indexOf(searchStr);
            if (idx !== -1) {
                textarea.setSelectionRange(idx, idx + searchStr.length);
            }
        }
      }, 150); // Provide enough frames for the filter reset to flush to DOM
    };
    if (!isPanelOpen) { setIsPanelOpen(true); setTimeout(jumpToConcept, 50); } else jumpToConcept();
  };

  const handleAddConcept = () => {
    if (viewingConceptVersion || isTimeRangeActive) return;
    if (conceptFilter) setConceptFilter('');
    const newText = (projectData.conceptsText || '').trimEnd() + "\n\n# New Concept\n";
    setProjectData(prev => ({ ...prev, conceptsText: newText, concepts: parseConceptsText(newText) }));
    setActiveTab('concepts');
    setTimeout(() => {
       if (conceptsTextareaRef.current) {
         conceptsTextareaRef.current.focus();
         const len = conceptsTextareaRef.current.value.length;
         conceptsTextareaRef.current.setSelectionRange(len, len);
         conceptsTextareaRef.current.parentElement.parentElement.scrollTo({ top: conceptsTextareaRef.current.scrollHeight, behavior: 'smooth' });
       }
    }, 100);
  };

  const handleReviewConcepts = async () => {
    setIsReviewingConcepts(true);
    const fullStory = activePath.map(b => b.storyText).filter(Boolean).join('\n\n');
    const prompt = `Review the current Concept Database against the provided Story Text...\nStory Text:\n${fullStory || "(Story is currently empty)"}\n\nCurrent Concept Database:\n${projectData.conceptsText || "(Database is currently empty)"}`;
    const schema = { type: "OBJECT", properties: { reviewedConcepts: { type: "ARRAY", items: { type: "OBJECT", properties: { name: { type: "STRING" }, description: { type: "STRING" }, category: { type: "STRING" }, aliases: { type: "ARRAY", items: { type: "STRING" } } }, required: ["name", "description"] } } }, required: ["reviewedConcepts"] };
    
    try {
        const response = await generateAIResponseSafe(prompt, "You are a precise narrative consistency assistant.", schema);
        if (response?.error) { showToast(response.error); setIsReviewingConcepts(false); return; }

        if (response && response.reviewedConcepts && Array.isArray(response.reviewedConcepts)) {
            let newConceptsText = response.reviewedConcepts.map(c => {
                let text = `# ${c.name}\n${c.description}`;
                if (c.category) text += ` #${c.category.replace(/\s+/g, '_')}`;
                if (c.aliases && c.aliases.length > 0) text += ` ${c.aliases.map(a => a.includes(' ') ? `@[${a}]` : `@${a}`).join(' ')}`;
                return text;
            }).join('\n\n');

            const newConcepts = parseConceptsText(newConceptsText);
            const added = [], edited = [], deleted = [];

            Object.keys(newConcepts).forEach(k => {
                if (!projectData.concepts[k]) added.push(newConcepts[k].name);
                else {
                    const oC = projectData.concepts[k], nC = newConcepts[k];
                    if (oC.description !== nC.description || oC.category !== nC.category || (oC.aliases || []).sort().join(',') !== (nC.aliases || []).sort().join(',')) edited.push(nC.name);
                }
            });
            Object.keys(projectData.concepts).forEach(k => { if (!newConcepts[k]) deleted.push(projectData.concepts[k].name); });

            const versionSnapshot = { id: generateId(), timestamp: Date.now(), text: newConceptsText, changes: { added, edited, deleted } };
            setProjectData(prev => ({ ...prev, conceptsText: newConceptsText, concepts: newConcepts, conceptVersions: [versionSnapshot, ...(prev.conceptVersions || [])] }));
            setRecentReviewChanges({ added, edited, deleted });
            setViewingConceptVersion(null); setConceptFilter('');
        }
    } catch (e) { showToast("An unexpected error occurred during review."); }
    setIsReviewingConcepts(false);
  };

  const handleAIGeneration = async (blockId, reqMode = 'wand', isGhost = false, count = 3) => {
    if (generatingState.ids.length > 0) return; 
    const sysPrompt = ["You are a professional fiction writing assistant.", projectData.guides.overall ? `Overall Guide:\n${projectData.guides.overall}` : "", projectData.guides.chapter ? `Chapter Guide:\n${projectData.guides.chapter}` : ""].filter(Boolean).join("\n\n");
    let newBlocksDict = { ...projectData.blocks };
    const sourceBlock = newBlocksDict[blockId];
    const currentParentId = findParent(blockId, newBlocksDict)?.id || null;
    let targetBlockIds = [], generationType = 'both', promptContextPath = [], promptTargetOutline = "", textToRewrite = "";

    if (reqMode === 'fill-missing-stories' || reqMode === 'wand') {
        const blockIndex = activePath.findIndex(b => b.id === blockId);
        const blocksToFill = activePath.slice(0, blockIndex + 1).filter(b => !b.storyText?.trim());
        if (blocksToFill.length > 0) {
            targetBlockIds = blocksToFill.map(b => b.id);
            setGeneratingState({ ids: targetBlockIds, type: 'story' });
            const contextText = activePath.slice(0, blockIndex + 1).map(b => `Outline: ${b.outlineText || 'None'}\nStory: ${b.storyText || 'None'}`).join('\n\n---\n\n');
            const prompt = `Based on the following context, fill in the missing story text for empty blocks. Do not invent new outlines.\n\nContext:\n${contextText}${getRelevantConceptsPrompt(contextText, projectData.concepts)}`;
            const schema = { type: "OBJECT", properties: { storyBeats: { type: "ARRAY", items: { type: "STRING" } }, newConcepts: conceptsSchema }, required: ["storyBeats", "newConcepts"] };
            
            const response = await generateAIResponseSafe(prompt, sysPrompt, schema);
            if (response?.error) { showToast(response.error); setGeneratingState({ ids: [], type: null }); return; }

            if (response && response.storyBeats) {
                setProjectData(prev => {
                    const blocks = { ...prev.blocks };
                    targetBlockIds.forEach((id, idx) => { if (response.storyBeats[idx]) blocks[id] = { ...blocks[id], storyText: response.storyBeats[idx] }; });
                    return { ...prev, blocks };
                });
            }
            setGeneratingState({ ids: [], type: null });
            return;
        } else if (reqMode === 'fill-missing-stories') reqMode = 'story-shortcut';
    }

    if (reqMode === 'rewrite-outline' || reqMode === 'rewrite-story') {
        targetBlockIds = [blockId]; generationType = reqMode; promptContextPath = getPathTo(blockId, newBlocksDict).slice(0, -1); textToRewrite = reqMode === 'rewrite-outline' ? sourceBlock.outlineText : sourceBlock.storyText;
    } else if (reqMode === 'expand-outline') {
        targetBlockIds = [blockId]; generationType = 'expand-outline'; promptContextPath = getPathTo(blockId, newBlocksDict).slice(0, -1); textToRewrite = sourceBlock.outlineText;
    } else if (reqMode === 'regenerate-outline' || reqMode === 'regenerate-story') {
        if (!currentParentId) { showToast("Cannot branch the very first root block."); return; }
        const newBlock = createNewBlock(reqMode === 'regenerate-story' ? sourceBlock.outlineText : '', '');
        newBlocksDict[newBlock.id] = newBlock; newBlocksDict[currentParentId] = { ...newBlocksDict[currentParentId], childrenIds: [...newBlocksDict[currentParentId].childrenIds, newBlock.id], activeChildId: newBlock.id };
        targetBlockIds = [newBlock.id]; generationType = reqMode === 'regenerate-outline' ? 'outline' : 'story'; promptTargetOutline = reqMode === 'regenerate-story' ? sourceBlock.outlineText : ""; promptContextPath = getPathTo(currentParentId, newBlocksDict);
    } else {
        const hasOutline = !!sourceBlock.outlineText?.trim(), hasStory = !!sourceBlock.storyText?.trim();
        if (reqMode === 'outline-shortcut') {
            if (!hasOutline) { targetBlockIds = [sourceBlock.id]; generationType = 'outline'; promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : []; } 
            else {
                const newAIBlock = createNewBlock('', ''); newAIBlock.childrenIds = [...sourceBlock.childrenIds]; newAIBlock.activeChildId = sourceBlock.activeChildId; newBlocksDict[newAIBlock.id] = newAIBlock;
                if (currentParentId) { newBlocksDict[currentParentId] = { ...newBlocksDict[currentParentId], childrenIds: [...newBlocksDict[currentParentId].childrenIds, newAIBlock.id], activeChildId: newAIBlock.id }; targetBlockIds = [newAIBlock.id]; } 
                else targetBlockIds = [sourceBlock.id]; 
                generationType = 'outline'; promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : [];
            }
        } else if (reqMode === 'story-shortcut' || reqMode === 'wand') {
            if (!hasStory) { targetBlockIds = [sourceBlock.id]; generationType = hasOutline ? 'story' : 'both'; promptTargetOutline = hasOutline ? sourceBlock.outlineText : ""; promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : []; } 
            else {
                const newAIBlock = createNewBlock(sourceBlock.outlineText || '', ''); newAIBlock.childrenIds = [...sourceBlock.childrenIds]; newAIBlock.activeChildId = sourceBlock.activeChildId; newBlocksDict[newAIBlock.id] = newAIBlock;
                if (currentParentId) { newBlocksDict[currentParentId] = { ...newBlocksDict[currentParentId], childrenIds: [...newBlocksDict[currentParentId].childrenIds, newAIBlock.id], activeChildId: newAIBlock.id }; targetBlockIds = [newAIBlock.id]; } 
                else targetBlockIds = [sourceBlock.id]; 
                generationType = hasOutline ? 'story' : 'both'; promptTargetOutline = hasOutline ? sourceBlock.outlineText : ""; promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : [];
            }
        } else if (reqMode === 'multiple-outlines') {
            generationType = 'multiple-outlines'; let firstTargetId;
            if (!hasOutline && !hasStory) { firstTargetId = sourceBlock.id; promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : []; } 
            else {
                const newAIBlock = createNewBlock('', ''); newAIBlock.childrenIds = [...sourceBlock.childrenIds]; newAIBlock.activeChildId = sourceBlock.activeChildId; newBlocksDict[newAIBlock.id] = newAIBlock;
                if (currentParentId) { newBlocksDict[currentParentId] = { ...newBlocksDict[currentParentId], childrenIds: [...newBlocksDict[currentParentId].childrenIds, newAIBlock.id], activeChildId: newAIBlock.id }; firstTargetId = newAIBlock.id; } 
                else firstTargetId = sourceBlock.id; promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : [];
            }
            targetBlockIds = [firstTargetId]; let currParent = firstTargetId;
            for(let i=1; i < count; i++) {
                const nextBlock = createNewBlock('', ''); nextBlock.childrenIds = [...newBlocksDict[currParent].childrenIds]; nextBlock.activeChildId = newBlocksDict[currParent].activeChildId;
                newBlocksDict[nextBlock.id] = nextBlock; newBlocksDict[currParent] = { ...newBlocksDict[currParent], childrenIds: [nextBlock.id], activeChildId: nextBlock.id };
                currParent = nextBlock.id; targetBlockIds.push(nextBlock.id);
            }
        }
    }

    setGeneratingState({ ids: targetBlockIds, type: generationType });
    setProjectData(prev => ({ ...prev, blocks: newBlocksDict }));

    const contextText = promptContextPath.slice(-10).map(b => `Outline: ${b.outlineText || 'None'}\nStory: ${b.storyText || 'None'}`).join('\n\n---\n\n'); 
    let prompt = "", schema = {};

    if (generationType === 'rewrite-outline') { prompt = `Rewrite outline beat.\nContext:\n${contextText}\n\nBeat:\n${textToRewrite}`; schema = { type: "OBJECT", properties: { outlineBeat: { type: "STRING" }, newConcepts: conceptsSchema }, required: ["outlineBeat", "newConcepts"] }; } 
    else if (generationType === 'expand-outline') { prompt = `Expand outline beat into sequence.\nContext:\n${contextText}\n\nBeat:\n${textToRewrite}`; schema = { type: "OBJECT", properties: { outlineBeats: { type: "ARRAY", items: { type: "STRING" } }, newConcepts: conceptsSchema }, required: ["outlineBeats", "newConcepts"] }; } 
    else if (generationType === 'rewrite-story') { prompt = `Rewrite story paragraph.\nContext:\n${contextText}\n\nParagraph:\n${textToRewrite}`; schema = { type: "OBJECT", properties: { text: { type: "STRING" }, newConcepts: conceptsSchema }, required: ["text", "newConcepts"] }; } 
    else if (generationType === 'story') { prompt = `Write story text for target outline beat.\nContext:\n${contextText}\n\nTarget Beat:\n${promptTargetOutline}`; schema = { type: "OBJECT", properties: { text: { type: "STRING" }, newConcepts: conceptsSchema }, required: ["text", "newConcepts"] }; } 
    else if (generationType === 'both') { prompt = `Write next block outline and story.\nContext:\n${contextText}`; schema = { type: "OBJECT", properties: { outlineBeat: { type: "STRING" }, text: { type: "STRING" }, newConcepts: conceptsSchema }, required: ["outlineBeat", "text", "newConcepts"] }; } 
    else if (generationType === 'outline') { prompt = `Write next outline beat.\nContext:\n${contextText}`; schema = { type: "OBJECT", properties: { outlineBeat: { type: "STRING" }, newConcepts: conceptsSchema }, required: ["outlineBeat", "newConcepts"] }; } 
    else if (generationType === 'multiple-outlines') { prompt = `Generate next ${count} outline beats.\nContext:\n${contextText}`; schema = { type: "OBJECT", properties: { outlineBeats: { type: "ARRAY", items: { type: "STRING" } }, newConcepts: conceptsSchema }, required: ["outlineBeats", "newConcepts"] }; }
    
    const response = await generateAIResponseSafe(prompt, sysPrompt, schema);
    if (response?.error) { showToast(response.error); setGeneratingState({ ids: [], type: null }); return; }
    
    if (response) {
      setProjectData(prev => {
        const blocks = { ...prev.blocks };
        if (generationType === 'rewrite-outline') blocks[targetBlockIds[0]] = { ...blocks[targetBlockIds[0]], outlineText: response.outlineBeat || '' };
        else if (generationType === 'expand-outline') {
            const beats = response.outlineBeats || [];
            if (beats.length > 0) {
                if (!currentParentId) {
                    blocks[blockId].outlineText = beats[0];
                    const newChain = beats.slice(1).map(beat => createNewBlock(beat, ''));
                    if (newChain.length > 0) {
                        for (let i = 0; i < newChain.length - 1; i++) { newChain[i].childrenIds = [newChain[i+1].id]; newChain[i].activeChildId = newChain[i+1].id; }
                        newChain[newChain.length - 1].childrenIds = [...sourceBlock.childrenIds]; newChain[newChain.length - 1].activeChildId = sourceBlock.activeChildId;
                        newChain.forEach(b => blocks[b.id] = b); blocks[blockId].childrenIds = [newChain[0].id]; blocks[blockId].activeChildId = newChain[0].id;
                    }
                } else {
                    const newChain = beats.map(beat => createNewBlock(beat, ''));
                    for (let i = 0; i < newChain.length - 1; i++) { newChain[i].childrenIds = [newChain[i+1].id]; newChain[i].activeChildId = newChain[i+1].id; }
                    newChain[newChain.length - 1].childrenIds = [...sourceBlock.childrenIds]; newChain[newChain.length - 1].activeChildId = sourceBlock.activeChildId;
                    newChain.forEach(b => blocks[b.id] = b); blocks[currentParentId] = { ...blocks[currentParentId], childrenIds: [...blocks[currentParentId].childrenIds, newChain[0].id], activeChildId: newChain[0].id };
                }
            }
        } else if (generationType === 'rewrite-story') blocks[targetBlockIds[0]] = { ...blocks[targetBlockIds[0]], storyText: response.text || '' };
        else if (generationType === 'story') blocks[targetBlockIds[0]] = { ...blocks[targetBlockIds[0]], storyText: response.text || '' };
        else if (generationType === 'both') blocks[targetBlockIds[0]] = { ...blocks[targetBlockIds[0]], outlineText: response.outlineBeat || '', storyText: response.text || '' };
        else if (generationType === 'outline') blocks[targetBlockIds[0]] = { ...blocks[targetBlockIds[0]], outlineText: response.outlineBeat || '' };
        else if (generationType === 'multiple-outlines') targetBlockIds.forEach((id, index) => blocks[id] = { ...blocks[id], outlineText: response.outlineBeats?.[index] || '' });
        
        let newConceptsText = prev.conceptsText || '';
        let conceptsDict = { ...prev.concepts };
        let conceptVersions = prev.conceptVersions ? [...prev.conceptVersions] : [];
        let addedAny = false; const addedNames = [];

        if (response.newConcepts && Array.isArray(response.newConcepts)) {
            response.newConcepts.forEach(c => {
                if (c && c.name) {
                    const cid = c.name.toLowerCase().trim();
                    const exists = Object.values(conceptsDict).some(existing => existing.name.toLowerCase() === cid || (existing.aliases && existing.aliases.some(a => a.toLowerCase() === cid)));
                    if (!exists) {
                        addedAny = true; addedNames.push(c.name);
                        let textToAppend = `\n\n# ${c.name}\n${c.description || ''}`;
                        if (c.category) textToAppend += ` #${c.category.replace(/\s+/g, '_')}`;
                        newConceptsText += textToAppend;
                    }
                }
            });
        }
        if (addedAny) {
            newConceptsText = newConceptsText.trimStart(); conceptsDict = parseConceptsText(newConceptsText);
            const versionSnapshot = { id: generateId(), timestamp: Date.now(), text: newConceptsText, changes: { added: addedNames, edited: [], deleted: [] } };
            conceptVersions = [versionSnapshot, ...conceptVersions];
        }
        return { ...prev, blocks, ...(addedAny ? { conceptsText: newConceptsText, concepts: conceptsDict, conceptVersions } : {}) };
      });
    }
    setGeneratingState({ ids: [], type: null });
  };

  const exportData = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(projectData, null, 2));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute("href", dataStr); dlAnchorElem.setAttribute("download", `story_export_${Date.now()}.json`); dlAnchorElem.click();
  };

  const importData = (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => { try { const parsed = JSON.parse(event.target.result); if (parsed && parsed.blocks && parsed.rootId) setProjectData(parsed); else showToast("Invalid project file."); } catch (err) { showToast("Error parsing JSON file."); } };
    reader.readAsText(file);
  };

  const handleTimelineReorder = (sourceIndex, targetIndex) => {
      setProjectData(prev => {
          const newOrder = [...prev.timelineOrder];
          const [moved] = newOrder.splice(sourceIndex, 1);
          newOrder.splice(targetIndex, 0, moved);
          return { ...prev, timelineOrder: newOrder };
      });
  };

  return (
    <div className="fixed inset-0 flex bg-[#fafafa] text-slate-800 font-sans overflow-hidden">
      
      {/* Toast Notification */}
      {toast && (
          <div className="fixed bottom-24 right-8 bg-slate-800 text-white px-4 py-3 rounded-lg shadow-2xl z-[100] flex items-center gap-3 animate-in fade-in slide-in-from-bottom-5">
              <span className="text-sm font-medium">{toast}</span>
              <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white"><X size={16} /></button>
          </div>
      )}

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-white relative h-full shadow-[0_0_40px_rgba(0,0,0,0.03)] z-10">
        <header className="h-14 border-b border-slate-200 flex items-center justify-between px-4 md:px-6 bg-white shrink-0 z-20 relative">
          <div className="flex items-center gap-4 flex-1 min-w-[250px]">
              <div className="flex bg-slate-100 rounded-md p-0.5 border border-slate-200 shrink-0">
                <button onClick={() => setMainView('story')} className={`px-2 md:px-3 py-1.5 flex items-center gap-1.5 rounded-sm text-[13px] md:text-sm font-medium transition-colors ${mainView === 'story' ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500 hover:text-slate-700'}`}><FileText size={14} /> <span className="hidden lg:inline">Story</span></button>
                <button onClick={() => setMainView('graph')} className={`px-2 md:px-3 py-1.5 flex items-center gap-1.5 rounded-sm text-[13px] md:text-sm font-medium transition-colors ${mainView === 'graph' ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500 hover:text-slate-700'}`}><Network size={14} /> <span className="hidden lg:inline">Map</span></button>
              </div>
              <input type="text" className="text-[16px] md:text-lg font-semibold bg-transparent border-none outline-none focus:ring-0 truncate w-full text-slate-800 placeholder-slate-400" value={projectData.title} onChange={(e) => setProjectData({...projectData, title: e.target.value})} placeholder="Story Title" />
          </div>

          <div className="flex items-center space-x-1 md:space-x-2 text-slate-500 shrink-0">
            {mainView === 'story' && (
                <button onClick={() => setShowOutlines(!showOutlines)} className="p-1.5 md:p-2 hover:bg-slate-100 rounded-md transition-colors flex items-center space-x-2" title={showOutlines ? "Hide Outlines" : "Show Outlines"}>
                  {showOutlines ? <Columns size={18} className="text-blue-600" /> : <Columns size={18} />}
                  <span className="text-sm font-medium hidden lg:inline">{showOutlines ? 'Dual Pane' : 'Story Only'}</span>
                </button>
            )}
            <div className="w-px h-4 bg-slate-300 mx-1 md:mx-2"></div>
            <label className="cursor-pointer p-1.5 md:p-2 hover:bg-slate-100 rounded-md transition-colors"><Upload size={18} /><input type="file" accept=".json" className="hidden" onChange={importData} /></label>
            <button onClick={exportData} className="p-1.5 md:p-2 hover:bg-slate-100 rounded-md transition-colors"><Download size={18} /></button>
            <button onClick={() => setIsPanelOpen(!isPanelOpen)} className={`p-1.5 md:p-2 hover:bg-slate-100 rounded-md transition-colors ${isPanelOpen ? 'text-blue-600' : ''}`}>{isPanelOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}</button>
          </div>
        </header>

        {mainView === 'story' ? (
            <div className="flex-1 relative overflow-auto snap-x snap-mandatory scrollbar-none" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
              <div className={`mx-auto flex flex-col min-h-full pt-8 md:pt-12 transition-all duration-300 ${showOutlines ? 'w-[185vw] md:w-full max-w-5xl' : 'w-full max-w-5xl'}`}>
                  <DualColumnEditor 
                      activePath={activePath} 
                      onBlocksUpdate={updateBlocksFromEditor} 
                      concepts={projectData.concepts}
                      showOutlines={showOutlines}
                      onConceptClick={handleConceptClick}
                      onAIRequest={handleAIGeneration}
                      onAppendBlock={handleAppendNewBlock}
                      generatingState={generatingState}
                      visibleBlockIds={visibleBlockIds}
                      isCtrlPressed={isCtrlPressed}
                  />
              </div>
            </div>
        ) : (
            <PhysicsGraph concepts={projectData.concepts} blocks={projectData.blocks} onConceptClick={handleConceptClick} />
        )}
        
        <TimelineSlider events={projectData.timelineOrder} range={timeRange} setRange={setTimeRange} onReorder={handleTimelineReorder} />
      </div>

      {/* RIGHT: Sidebar Panels */}
      {isPanelOpen && (
        <div className="w-80 bg-[#fafafa] border-l border-slate-200 flex flex-col shrink-0 absolute md:relative right-0 top-14 md:top-0 bottom-0 z-30 shadow-2xl md:shadow-none transition-transform">
          <div className="flex border-b border-slate-200 bg-slate-100 shrink-0">
            <TabButton active={activeTab === 'concepts'} onClick={() => setActiveTab('concepts')} icon={<BookOpen size={16}/>} label="Concepts" />
            <TabButton active={activeTab === 'guides'} onClick={() => setActiveTab('guides')} icon={<Settings size={16}/>} label="Guides" />
          </div>

          {activeTab === 'concepts' && (
            <div className="flex-1 flex flex-col relative min-h-0 bg-[#fafafa] group/editor">
              <div className="flex gap-2 p-3 border-b border-slate-200 shrink-0 bg-[#fafafa] sticky top-0 z-40 items-center">
                <select className="text-sm bg-white border border-slate-200 rounded-md p-1.5 focus:outline-none max-w-[125px] truncate cursor-pointer text-slate-700 shadow-sm" value={viewingConceptVersion || 'latest'} onChange={e => setViewingConceptVersion(e.target.value === 'latest' ? null : e.target.value)}>
                   <option value="latest">Latest Draft</option>
                   {(projectData.conceptVersions || []).map((v, i) => (<option key={v.id} value={v.id}>Review {projectData.conceptVersions.length - i}</option>))}
                </select>
                <div className="relative flex-1">
                  <input type="text" placeholder="Filter..." value={conceptFilter} onChange={(e) => setConceptFilter(e.target.value)} className="w-full pl-7 pr-7 py-1.5 bg-white shadow-sm border border-slate-200 rounded-md text-[13px] outline-none" />
                  <div className="absolute left-2 top-2 text-slate-400"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg></div>
                  {conceptFilter && (<button onClick={() => setConceptFilter('')} className="absolute right-2 top-2 text-slate-400"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>)}
                </div>
                <button onClick={handleReviewConcepts} disabled={isReviewingConcepts || !!viewingConceptVersion || isTimeRangeActive} className="flex items-center justify-center p-1.5 bg-blue-50 text-blue-600 rounded-md shadow-sm border border-blue-100 hover:bg-blue-100 disabled:opacity-40">
                    {isReviewingConcepts ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                </button>
              </div>

              {(viewingConceptVersion || isTimeRangeActive) && (
                <div className="bg-amber-50 text-amber-800 p-3 text-sm flex flex-col gap-1 border-b border-amber-200 shrink-0">
                   <div className="font-medium">{isTimeRangeActive ? 'Viewing Time Range (Read-Only)' : 'Viewing Past Review (Read-Only)'}</div>
                   {isTimeRangeActive && <div className="text-xs opacity-75">Clear timeline filter below to edit concepts.</div>}
                </div>
              )}
              
              <div className="flex-1 relative overflow-y-auto">
                <div className="relative w-full min-h-full">
                    <div className="absolute top-0 left-0 w-full h-full pointer-events-none whitespace-pre-wrap break-words font-sans text-[16px] md:text-[15px] leading-relaxed p-4 pb-32">
                       {renderConceptsHighlight(visibleConceptsText, projectData.concepts, handleConceptClick, isCtrlPressed)}
                    </div>
                    <textarea ref={conceptsTextareaRef} value={visibleConceptsText} onChange={handleConceptsChange} readOnly={!!viewingConceptVersion || isTimeRangeActive} className={`w-full resize-none overflow-hidden border-none outline-none focus:ring-0 leading-relaxed font-sans text-[16px] md:text-[15px] p-4 pb-32 relative z-10 touch-manipulation bg-transparent text-transparent selection:bg-blue-200/50 ${(viewingConceptVersion || isTimeRangeActive) ? 'caret-transparent' : 'caret-black'}`} spellCheck={false} placeholder="# Concept Name&#10;Description..." />
                    {!viewingConceptVersion && !isTimeRangeActive && (
                       <div className="absolute right-4 bottom-4 opacity-0 group-hover/editor:opacity-100 transition-opacity z-20"><button onClick={handleAddConcept} className="p-3 bg-blue-600 text-white rounded-full shadow-lg hover:bg-blue-700 transition-colors"><Plus size={20} /></button></div>
                    )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'guides' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-6 bg-[#fafafa]">
              <div>
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">API Configuration</h3>
                <input 
                  type="password" 
                  placeholder="Paste Gemini API Key here..." 
                  className="w-full text-sm p-3 border border-slate-200 shadow-sm rounded-md bg-white outline-none focus:border-blue-300" 
                  value={projectData.apiKey || ''} 
                  onChange={(e) => setProjectData(prev => ({...prev, apiKey: e.target.value}))} 
                />
                <p className="text-xs text-slate-500 mt-1">Your key is stored safely in your browser's local storage.</p>
              </div>
              <div><h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Overall Guide</h3><textarea className="w-full text-sm p-3 border border-slate-200 shadow-sm rounded-md bg-white min-h-[120px] outline-none focus:border-blue-300" value={projectData.guides.overall} onChange={(e) => setProjectData(prev => ({...prev, guides: {...prev.guides, overall: e.target.value}}))} /></div>
              <div><h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Chapter Guide</h3><textarea className="w-full text-sm p-3 border border-slate-200 shadow-sm rounded-md bg-white min-h-[120px] outline-none focus:border-blue-300" value={projectData.guides.chapter} onChange={(e) => setProjectData(prev => ({...prev, guides: {...prev.guides, chapter: e.target.value}}))} /></div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const renderHighlightedText = (text, concepts, onConceptClick, isCtrlPressed) => {
  if (!text) return null;
  const searchPhrases = [];
  Object.values(concepts || {}).forEach(c => {
    if (c.name && c.name.trim().length > 2) searchPhrases.push({ text: c.name.trim(), id: c.id });
    if (c.aliases) c.aliases.forEach(alias => { if (alias && alias.trim().length > 2) searchPhrases.push({ text: alias.trim(), id: c.id }); });
  });

  searchPhrases.sort((a, b) => b.text.length - a.text.length);
  
  const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = searchPhrases.map(p => escapeRegExp(p.text)).join('|');
  const refPattern = pattern ? `|(\\b(?:${pattern})\\b)` : '';

  // If there's neither a timeline marker nor any concepts, fast exit
  if (!text.includes('~') && searchPhrases.length === 0) {
      return <span className="text-transparent">{text}</span>;
  }

  // Uses ^ with 'm' flag to safely preserve newlines before markers
  const combinedRegex = new RegExp(`(^\\s*~\\s+.*)${refPattern}`, 'gmi');
  const parts = text.split(combinedRegex).filter(p => p !== undefined && p !== '');

  return parts.map((part, i) => {
    if (/^\s*~\s+/.test(part)) { 
        const match = part.match(/^(\s*~)(\s+)(.*)$/); 
        if (!match) return <span key={i} className="text-transparent">{part}</span>;
        return <span key={i}><span className="text-emerald-500 opacity-50">{match[1]}</span><span>{match[2]}</span><span className="text-emerald-600">{match[3]}</span></span>; 
    }

    if (searchPhrases.length > 0) {
        const matchedPhrase = searchPhrases.find(p => p.text.toLowerCase() === part.toLowerCase());
        if (matchedPhrase) {
          return <span key={i} className={`text-blue-600 underline decoration-blue-200 underline-offset-4 transition-colors hover:text-blue-800 ${isCtrlPressed ? 'cursor-pointer pointer-events-auto' : 'pointer-events-none'}`} onClick={(e) => { e.stopPropagation(); e.preventDefault(); onConceptClick(matchedPhrase.id); }}>{part}</span>;
        }
    }
    return <span key={i} className="text-transparent">{part}</span>;
  });
};

const renderConceptsHighlight = (text, conceptsDict, onConceptClick, isCtrlPressed) => {
  if (!text) return null;
  const searchPhrases = [];
  Object.values(conceptsDict).forEach(c => {
    if (c.name && c.name.trim().length > 2) searchPhrases.push({ text: c.name.trim(), id: c.id });
    if (c.aliases) c.aliases.forEach(alias => { if (alias && alias.trim().length > 2) searchPhrases.push({ text: alias.trim(), id: c.id }); });
  });
  searchPhrases.sort((a, b) => b.text.length - a.text.length);
  const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const refPattern = searchPhrases.length > 0 ? `|(\\b(?:${searchPhrases.map(p => escapeRegExp(p.text)).join('|')})\\b)` : '';
  
  // ^ with 'm' flag acts as a zero-width assertion, perfectly protecting the \n character
  const combinedRegex = new RegExp(`(^#\\s+.*)|(^\\s*~\\s+.*)|(@\\[.*?\\])|(@[a-zA-Z0-9_-]+)|(#[a-zA-Z0-9_-]+)${refPattern}`, 'gmi');
  const parts = text.split(combinedRegex).filter(p => p !== undefined && p !== '');

  return parts.map((part, i) => {
    if (/^#\s+/.test(part)) { 
        const match = part.match(/^(#\s+)(.*)$/); 
        if (!match) return <span key={i} className="text-slate-900 pointer-events-none">{part}</span>;
        return <span key={i} id={`concept-${match[2].trim().toLowerCase()}`}><span className="text-slate-400 opacity-50">{match[1]}</span><span className="text-blue-600">{match[2]}</span></span>; 
    }
    if (/^\s*~\s+/.test(part)) { 
        const match = part.match(/^(\s*~)(\s+)(.*)$/); 
        if (!match) return <span key={i} className="text-slate-900 pointer-events-none">{part}</span>;
        return <span key={i}><span className="text-emerald-500 opacity-50">{match[1]}</span><span>{match[2]}</span><span className="text-emerald-600">{match[3]}</span></span>; 
    }
    if (part.startsWith('@[')) return <span key={i} className="text-blue-600"><span className="opacity-50">@[</span>{part.slice(2, -1)}<span className="opacity-50">]</span></span>;
    if (part.startsWith('@')) return <span key={i} className="text-blue-600"><span className="opacity-50">@</span>{part.slice(1)}</span>;
    if (part.startsWith('#')) return <span key={i} className="text-slate-500"><span className="opacity-50">#</span>{part.slice(1)}</span>;
    
    const matchedRef = searchPhrases.find(p => p.text.toLowerCase() === part.toLowerCase());
    if (matchedRef) {
        return <span key={i} className={`text-blue-600 underline decoration-blue-200 underline-offset-4 transition-colors hover:text-blue-800 ${isCtrlPressed ? 'cursor-pointer pointer-events-auto' : 'pointer-events-none'}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); onConceptClick(matchedRef.id); }}>{part}</span>;
    }
    return <span key={i} className="text-slate-900 pointer-events-none">{part}</span>;
  });
};

const TabButton = ({ active, onClick, icon, label }) => (
  <button onClick={onClick} className={`flex-1 py-3 px-2 text-sm font-medium flex items-center justify-center space-x-2 transition-colors ${active ? 'bg-[#fafafa] text-blue-600 border-t-2 border-blue-600 z-10' : 'text-slate-500 hover:bg-white hover:text-slate-700 border-t-2 border-transparent shadow-inner'}`}>
    {icon} <span>{label}</span>
  </button>
);