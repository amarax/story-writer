import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  GripVertical, Plus, GitBranch, Download, Upload, 
  BookOpen, Type, Trash2, Wand2, Settings, ChevronRight, 
  ChevronLeft, Columns, Layers, Loader2, PanelRightClose, PanelRightOpen,
  Edit2, List, Maximize, Sparkles, X, Network, FileText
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
  version: 2,
  title: "Untitled Story",
  rootId: 'root-block',
  blocks: {
    'root-block': {
      id: 'root-block',
      outlineText: '',
      storyText: '',
      childrenIds: [],
      activeChildId: null,
    }
  },
  conceptsText: '',
  concepts: {},
  conceptVersions: [],
  guides: { overall: '', chapter: '' }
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

// --- Single Editor Concepts Parser ---
const parseConceptsText = (text) => {
  if (!text) return {};
  const blocks = text.split(/(?=^#\s+)/m).filter(b => b.trim());
  const newConcepts = {};
  
  blocks.forEach((block, index) => {
    const lines = block.split('\n');
    const headerMatch = lines[0].match(/^#\s+(.+)$/);
    if (!headerMatch) return;
    
    let nameLine = headerMatch[1].trim();
    
    // Extract Tags
    const tags = [];
    const tagMatches = block.match(/#[a-zA-Z0-9_-]+/gm); 
    if (tagMatches) {
       tagMatches.forEach(m => tags.push(m.substring(1).trim()));
    }
    const category = tags.length > 0 ? tags[0] : '';
    
    // Extract Aliases
    const aliases = [];
    const aliasMatches1 = block.match(/@\[([^\]]+)\]/g);
    if (aliasMatches1) aliasMatches1.forEach(m => aliases.push(m.substring(2, m.length - 1).trim()));
    
    const aliasMatches2 = block.match(/@([a-zA-Z0-9_-]+)/g);
    if (aliasMatches2) aliasMatches2.forEach(m => aliases.push(m.substring(1).trim()));

    // Clean name 
    let name = nameLine;
    tags.forEach(t => name = name.replace(`#${t}`, ''));
    aliases.forEach(a => {
       name = name.replace(`@[${a}]`, '');
       name = name.replace(`@${a}`, '');
    });
    name = name.trim();
    const id = name.toLowerCase();

    newConcepts[id] = { id, index, name, aliases: [...new Set(aliases)], category, description: block.trim() };
  });
  return newConcepts;
};

// --- Contextual Relevance Helper ---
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
        break; // Found a match for this concept, no need to check other aliases
      }
    }
  });

  const contentStr = Array.from(relevantConcepts)
    .filter(c => c.name && c.description)
    .map(c => `- ${c.name}${c.category ? ` (${c.category})` : ''}: ${c.description}`)
    .join('\n');
    
  return contentStr ? `\n\nRelevant Concept Database Reference:\n${contentStr}` : "";
};

// --- Force Directed Graph Sub-Component ---
const CATEGORY_COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#14b8a6'];
const getCategoryColor = (category) => {
    if (!category) return '#94a3b8';
    const normalized = category.toLowerCase();
    let hash = 0;
    for (let i = 0; i < normalized.length; i++) hash = normalized.charCodeAt(i) + ((hash << 5) - hash);
    return CATEGORY_COLORS[Math.abs(hash) % CATEGORY_COLORS.length];
};

const ConceptGraph = ({ concepts, onConceptClick }) => {
    const canvasRef = useRef(null);
    const wrapperRef = useRef(null);

    const stateRef = useRef({
        nodes: [],
        links: [],
        transform: { x: 0, y: 0, k: 1 },
        draggedNode: null,
        hoveredNode: null,
    });

    // 1. Build Nodes & Edges from Concept Dictionary
    useEffect(() => {
        const oldNodesMap = new Map(stateRef.current.nodes.map(n => [n.id, n]));
        const oldNodesByIndex = new Map(stateRef.current.nodes.map(n => [n.index, n]));
        const matchedOldNodes = new Set();
        
        const conceptValues = Object.values(concepts);

        // First pass: identify old nodes matched by exact ID to prevent index fallback collisions
        conceptValues.forEach(c => {
            if (oldNodesMap.has(c.id)) {
                matchedOldNodes.add(c.id);
            }
        });
        
        const newNodes = conceptValues.map(c => {
            let old = oldNodesMap.get(c.id);
            
            // Fallback: If name changed (ID changed) but it's the same editor block index, maintain position
            if (!old) {
                const fallback = oldNodesByIndex.get(c.index);
                if (fallback && !matchedOldNodes.has(fallback.id)) {
                    old = fallback;
                    matchedOldNodes.add(fallback.id);
                }
            }

            return {
                id: c.id,
                index: c.index,
                name: c.name,
                category: c.category,
                x: old ? old.x : (Math.random() - 0.5) * 500,
                y: old ? old.y : (Math.random() - 0.5) * 500,
                vx: old ? old.vx : 0,
                vy: old ? old.vy : 0,
                radius: 24
            };
        });

        const newLinks = [];
        conceptValues.forEach(source => {
            conceptValues.forEach(target => {
                if (source.id === target.id) return;
                const phrases = [target.name, ...(target.aliases || [])].filter(p => p && p.trim().length > 2);
                for (const phrase of phrases) {
                    const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    const regex = new RegExp(`\\b${escapeRegExp(phrase)}\\b`, 'i');
                    if (regex.test(source.description)) {
                        newLinks.push({ source: source.id, target: target.id });
                        break;
                    }
                }
            });
        });

        stateRef.current.nodes = newNodes;
        stateRef.current.links = newLinks;
    }, [concepts]);

    // 2. Physics & Rendering Engine
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        let animationFrameId;

        const resizeObserver = new ResizeObserver((entries) => {
            for (let entry of entries) {
                // Handle HiDPI displays for sharp text rendering
                const dpr = window.devicePixelRatio || 1;
                canvas.width = entry.contentRect.width * dpr;
                canvas.height = entry.contentRect.height * dpr;
                ctx.scale(dpr, dpr);
                canvas.style.width = `${entry.contentRect.width}px`;
                canvas.style.height = `${entry.contentRect.height}px`;
            }
        });
        resizeObserver.observe(wrapperRef.current);

        const render = () => {
            const { nodes, links, transform, hoveredNode, draggedNode } = stateRef.current;
            const rect = canvas.getBoundingClientRect();
            const width = rect.width;
            const height = rect.height;

            // --- Physics Integration ---
            // 1. Repulsion (Coulomb)
            for (let i = 0; i < nodes.length; i++) {
                for (let j = i + 1; j < nodes.length; j++) {
                    const n1 = nodes[i], n2 = nodes[j];
                    let dx = n2.x - n1.x;
                    let dy = n2.y - n1.y;
                    let distSq = dx*dx + dy*dy;
                    if (distSq === 0) { dx = (Math.random()-0.5)*10; dy = (Math.random()-0.5)*10; distSq = dx*dx+dy*dy; }
                    const dist = Math.sqrt(distSq);
                    const force = 6000 / distSq; 
                    const fx = (dx / dist) * force;
                    const fy = (dy / dist) * force;
                    n1.vx -= fx; n1.vy -= fy;
                    n2.vx += fx; n2.vy += fy;
                }
            }

            // 2. Attraction (Springs)
            links.forEach(l => {
                const n1 = nodes.find(n => n.id === l.source);
                const n2 = nodes.find(n => n.id === l.target);
                if (!n1 || !n2) return;
                let dx = n2.x - n1.x;
                let dy = n2.y - n1.y;
                const dist = Math.sqrt(dx*dx + dy*dy) || 1;
                const force = 0.03 * (dist - 200); // Spring rest length = 200
                const fx = (dx / dist) * force;
                const fy = (dy / dist) * force;
                n1.vx += fx; n1.vy += fy;
                n2.vx -= fx; n2.vy -= fy;
            });

            // 3. Gravity/Centering & Position Update
            nodes.forEach(n => {
                n.vx += (0 - n.x) * 0.003; 
                n.vy += (0 - n.y) * 0.003;
                n.vx *= 0.85; // Damping/Friction
                n.vy *= 0.85;
                
                if (draggedNode && draggedNode.id === n.id) {
                    n.vx = 0; n.vy = 0; // Fix position if user is dragging
                } else {
                    n.x += n.vx;
                    n.y += n.vy;
                }
            });

            // --- Drawing ---
            ctx.clearRect(0, 0, width, height);
            ctx.save();
            
            // Apply Camera Transform
            ctx.translate(width/2 + transform.x, height/2 + transform.y);
            ctx.scale(transform.k, transform.k);

            // Draw Edges
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 2 / transform.k;
            links.forEach(l => {
                const n1 = nodes.find(n => n.id === l.source);
                const n2 = nodes.find(n => n.id === l.target);
                if (n1 && n2) {
                    ctx.beginPath();
                    ctx.moveTo(n1.x, n1.y);
                    ctx.lineTo(n2.x, n2.y);
                    ctx.stroke();
                }
            });

            // Draw Nodes
            nodes.forEach(n => {
                ctx.beginPath();
                ctx.arc(n.x, n.y, n.radius, 0, 2 * Math.PI);
                ctx.fillStyle = getCategoryColor(n.category);
                ctx.fill();
                
                // Hover outline
                if (hoveredNode && hoveredNode.id === n.id) {
                    ctx.lineWidth = 6 / transform.k;
                    ctx.strokeStyle = '#1e293b';
                    ctx.stroke();
                } else {
                    ctx.lineWidth = 3 / transform.k;
                    ctx.strokeStyle = '#ffffff';
                    ctx.stroke();
                }

                // Text Label
                ctx.fillStyle = '#0f172a';
                const fontSize = Math.max(12 / transform.k, 4); 
                ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                ctx.fillText(n.name, n.x, n.y + n.radius + (6 / transform.k));
            });

            ctx.restore();
            animationFrameId = requestAnimationFrame(render);
        };
        
        render();

        return () => {
            cancelAnimationFrame(animationFrameId);
            resizeObserver.disconnect();
        };
    }, []);

    // 3. Interactions (Pan, Zoom, Drag)
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        let isDragging = false;
        let isPanning = false;
        let lastMouse = { x: 0, y: 0 };
        let dragDist = 0; // Track movement to distinguish click from drag

        const getGraphCoords = (mx, my) => {
            const rect = canvas.getBoundingClientRect();
            const { x: tx, y: ty, k } = stateRef.current.transform;
            return {
                x: (mx - rect.width/2 - tx) / k,
                y: (my - rect.height/2 - ty) / k
            };
        };

        const onMouseDown = (e) => {
            const rect = canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            lastMouse = { x: mx, y: my };
            dragDist = 0;
            
            const { x: gx, y: gy } = getGraphCoords(mx, my);
            
            let clickedNode = null;
            for (let i = stateRef.current.nodes.length - 1; i >= 0; i--) {
                const n = stateRef.current.nodes[i];
                const dx = n.x - gx;
                const dy = n.y - gy;
                if (dx*dx + dy*dy <= n.radius*n.radius) {
                    clickedNode = n;
                    break;
                }
            }
            
            if (clickedNode) {
                isDragging = true;
                stateRef.current.draggedNode = clickedNode;
            } else {
                isPanning = true;
            }
        };

        const onMouseMove = (e) => {
            const rect = canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            const dx = mx - lastMouse.x;
            const dy = my - lastMouse.y;
            
            const { x: gx, y: gy } = getGraphCoords(mx, my);
            
            if (isDragging && stateRef.current.draggedNode) {
                stateRef.current.draggedNode.x = gx;
                stateRef.current.draggedNode.y = gy;
                stateRef.current.draggedNode.vx = 0;
                stateRef.current.draggedNode.vy = 0;
                dragDist += Math.abs(dx) + Math.abs(dy);
            } else if (isPanning) {
                stateRef.current.transform.x += dx;
                stateRef.current.transform.y += dy;
                dragDist += Math.abs(dx) + Math.abs(dy);
            } else {
                // Hover detection
                let hovered = null;
                for (let i = stateRef.current.nodes.length - 1; i >= 0; i--) {
                    const n = stateRef.current.nodes[i];
                    const ndx = n.x - gx;
                    const ndy = n.y - gy;
                    if (ndx*ndx + ndy*ndy <= n.radius*n.radius) {
                        hovered = n;
                        break;
                    }
                }
                if (stateRef.current.hoveredNode !== hovered) {
                    stateRef.current.hoveredNode = hovered;
                    canvas.style.cursor = hovered ? 'grab' : 'grab'; // Custom cursor via state
                }
            }
            lastMouse = { x: mx, y: my };
        };

        const onMouseUp = () => {
            if (isDragging && stateRef.current.draggedNode && dragDist < 5) {
                 onConceptClick(stateRef.current.draggedNode.id);
            }
            isDragging = false;
            isPanning = false;
            stateRef.current.draggedNode = null;
        };

        const onWheel = (e) => {
            e.preventDefault();
            const rect = canvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            
            const scaleAdjust = Math.exp(-e.deltaY * 0.002);
            const t = stateRef.current.transform;
            
            const newK = Math.min(Math.max(t.k * scaleAdjust, 0.1), 5);
            const actualAdjust = newK / t.k;
            
            t.x = (mx - rect.width/2) - (mx - rect.width/2 - t.x) * actualAdjust;
            t.y = (my - rect.height/2) - (my - rect.height/2 - t.y) * actualAdjust;
            t.k = newK;
        };

        canvas.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        canvas.addEventListener('wheel', onWheel, { passive: false });

        return () => {
            canvas.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            canvas.removeEventListener('wheel', onWheel);
        };
    }, [onConceptClick]);

    return (
        <div ref={wrapperRef} className="w-full h-full bg-neutral-50 overflow-hidden relative" style={{ cursor: stateRef.current.isPanning ? 'grabbing' : 'grab' }}>
            <canvas ref={canvasRef} className="block w-full h-full outline-none" />
            <div className="absolute top-4 left-4 flex gap-2">
               <div className="bg-white/80 backdrop-blur-sm border border-neutral-200 shadow-sm text-xs text-neutral-500 px-3 py-1.5 rounded-full font-medium">
                  Scroll to zoom • Click & drag to move • Click node to view
               </div>
            </div>
        </div>
    );
};


// --- API & AI Helper ---
const apiKey = ""; // Injected by execution environment

async function generateAIResponse(promptText, systemPrompt, responseSchema) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`;
  
  const payload = {
    contents: [{ parts: [{ text: promptText }] }],
    systemInstruction: { parts: [{ text: systemPrompt }] },
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: responseSchema
    }
  };

  let retries = 5;
  let delay = 1000;

  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!response.ok) throw new Error(`API Error: ${response.status}`);
      const data = await response.json();
      const textResponse = data.candidates?.[0]?.content?.parts?.[0]?.text;
      return textResponse ? JSON.parse(textResponse) : null;
    } catch (err) {
      if (i === retries - 1) {
        alert("Failed to generate AI response. Please try again.");
        console.error(err);
        return null;
      }
      await new Promise(r => setTimeout(r, delay));
      delay *= 2;
    }
  }
}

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

// --- Main Component ---
export default function StoryWriterApp() {
  const [projectData, setProjectData] = useState(DEFAULT_STATE);
  const [mainView, setMainView] = useState('story'); // 'story' or 'graph'
  const [activeTab, setActiveTab] = useState('concepts'); 
  const [focusedBlock, setFocusedBlock] = useState({ id: null, field: null }); 
  const [generatingState, setGeneratingState] = useState({ ids: [], type: null }); 
  const [isReviewingConcepts, setIsReviewingConcepts] = useState(false);
  const [showOutlines, setShowOutlines] = useState(true);
  const [isPanelOpen, setIsPanelOpen] = useState(true);
  const [selectedConceptId, setSelectedConceptId] = useState(null);
  
  const [dragState, setDragState] = useState({ active: false, startIdx: null, currentIdx: null, field: null });

  // Concepts Filter & State Mapping
  const [conceptFilter, setConceptFilter] = useState('');
  const [hiddenConceptsText, setHiddenConceptsText] = useState('');
  const [visibleConceptsText, setVisibleConceptsText] = useState('');
  const isUserTypingConcept = useRef(false);

  // Concept Versioning State
  const [viewingConceptVersion, setViewingConceptVersion] = useState(null);
  const [recentReviewChanges, setRecentReviewChanges] = useState(null);

  const editorContainerRef = useRef(null);
  const conceptsTextareaRef = useRef(null);

  useEffect(() => {
    const saved = localStorage.getItem('storyWriterProject');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.version !== 2) {
            Object.values(parsed.blocks).forEach(b => {
                if (b.type === 'outline') { b.outlineText = b.text; b.storyText = ''; }
                else if (b.type === 'story') { b.storyText = b.text; b.outlineText = ''; }
            });
            parsed.version = 2;
        }
        if (typeof parsed.conceptsText !== 'string') {
            parsed.conceptsText = Object.values(parsed.concepts || {}).map(c => {
               let text = `# ${c.name}\n${c.description || ''}`;
               if (c.category) text += ` #${c.category.replace(/\s+/g, '_')}`;
               if (c.aliases && c.aliases.length > 0) {
                   text += ` ${c.aliases.map(a => a.includes(' ') ? `@[${a}]` : `@${a}`).join(' ')}`;
               }
               return text.trim();
            }).join('\n\n');
            parsed.concepts = parseConceptsText(parsed.conceptsText);
        }
        if (!parsed.conceptVersions) parsed.conceptVersions = [];
        setProjectData(parsed);
      } catch (e) {
        console.error("Failed to parse saved project", e);
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('storyWriterProject', JSON.stringify(projectData));
  }, [projectData]);

  useEffect(() => {
    if (window.innerWidth < 768) {
      setIsPanelOpen(false);
    }
  }, []);

  // Filter Engine Effect (Respects Version History)
  useEffect(() => {
    if (isUserTypingConcept.current) return;

    const baseText = viewingConceptVersion 
        ? projectData.conceptVersions?.find(v => v.id === viewingConceptVersion)?.text || ''
        : projectData.conceptsText || '';

    const lowerFilter = conceptFilter.toLowerCase();
    if (!lowerFilter) {
       setVisibleConceptsText(baseText);
       setHiddenConceptsText('');
    } else {
       const blocks = baseText.split(/(?=^#\s+)/m).filter(b => b.trim());
       const visible = [];
       const hidden = [];
       blocks.forEach(b => {
          if (b.toLowerCase().includes(lowerFilter)) {
             visible.push(b.trimEnd());
          } else {
             hidden.push(b.trimEnd());
          }
       });
       setVisibleConceptsText(visible.join('\n\n'));
       setHiddenConceptsText(hidden.join('\n\n'));
    }
  }, [conceptFilter, projectData.conceptsText, viewingConceptVersion, projectData.conceptVersions]);

  // Sync Concepts textarea height
  useEffect(() => {
    if (conceptsTextareaRef.current && activeTab === 'concepts') {
      conceptsTextareaRef.current.style.height = '0px';
      conceptsTextareaRef.current.style.height = `${Math.max(conceptsTextareaRef.current.scrollHeight, 300)}px`;
    }
  }, [visibleConceptsText, activeTab, isPanelOpen]);

  const handleConceptsChange = (e) => {
    if (viewingConceptVersion) return; // Prevent edits in read-only mode

    isUserTypingConcept.current = true;
    const newVisibleText = e.target.value;
    setVisibleConceptsText(newVisibleText);
    
    if (conceptFilter) {
       const newGlobal = newVisibleText + (hiddenConceptsText ? '\n\n' + hiddenConceptsText : '');
       setProjectData(prev => ({
          ...prev,
          conceptsText: newGlobal,
          concepts: parseConceptsText(newGlobal)
       }));
    } else {
       setProjectData(prev => ({
          ...prev,
          conceptsText: newVisibleText,
          concepts: parseConceptsText(newVisibleText)
       }));
    }
    setTimeout(() => { isUserTypingConcept.current = false; }, 0);
  };

  const getActivePath = useCallback(() => {
    const path = [];
    let currentId = projectData.rootId;
    while (currentId && projectData.blocks[currentId]) {
      const block = projectData.blocks[currentId];
      path.push(block);
      currentId = block.activeChildId || block.childrenIds[0];
    }
    return path;
  }, [projectData]);

  const activePath = getActivePath();

  // --- Multi-Selection Global Events ---
  useEffect(() => {
    const handleMouseUp = () => {
      setDragState(prev => {
        if (prev.startIdx === prev.currentIdx) return { active: false, startIdx: null, currentIdx: null, field: null };
        return prev;
      });
    };
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  useEffect(() => {
    const handleGlobalKey = (e) => {
      if (dragState.active && dragState.startIdx !== null) {
        if (e.key === 'Backspace' || e.key === 'Delete') {
          const start = Math.min(dragState.startIdx, dragState.currentIdx);
          const end = Math.max(dragState.startIdx, dragState.currentIdx);
          setProjectData(prev => {
            const blocks = { ...prev.blocks };
            for (let i = start; i <= end; i++) {
              const id = activePath[i].id;
              if (dragState.field === 'outline') blocks[id] = { ...blocks[id], outlineText: '' };
              else blocks[id] = { ...blocks[id], storyText: '' };
            }
            return { ...prev, blocks };
          });
          setDragState({ active: false, startIdx: null, currentIdx: null, field: null });
        } else if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
          const start = Math.min(dragState.startIdx, dragState.currentIdx);
          const end = Math.max(dragState.startIdx, dragState.currentIdx);
          let text = [];
          for (let i = start; i <= end; i++) {
            const b = activePath[i];
            text.push(dragState.field === 'outline' ? b.outlineText : b.storyText);
          }
          document.execCommand('copy');
          navigator.clipboard.writeText(text.join('\n\n')).catch(err => {
             // Fallback handled silently
          });
        } else if (e.key === 'Escape') {
          setDragState({ active: false, startIdx: null, currentIdx: null, field: null });
        } else if (e.shiftKey && e.key === 'ArrowDown') {
          e.preventDefault();
          setDragState(prev => ({ ...prev, currentIdx: Math.min(activePath.length - 1, prev.currentIdx + 1) }));
        } else if (e.shiftKey && e.key === 'ArrowUp') {
          e.preventDefault();
          setDragState(prev => ({ ...prev, currentIdx: Math.max(0, prev.currentIdx - 1) }));
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [dragState, activePath]);

  // --- Block Editing Actions ---
  const updateBlock = (id, updates) => {
    setProjectData(prev => ({
      ...prev,
      blocks: {
        ...prev.blocks,
        [id]: { ...prev.blocks[id], ...updates }
      }
    }));
  };

  const appendNewBlock = (parentId, fieldToFocus = 'story') => {
    setProjectData(prev => {
      const blocks = { ...prev.blocks };
      const parentBlock = blocks[parentId];
      if (!parentBlock) return prev;

      const newBlock = createNewBlock('', '');
      newBlock.childrenIds = [...parentBlock.childrenIds];
      newBlock.activeChildId = parentBlock.activeChildId;
      
      blocks[newBlock.id] = newBlock;
      blocks[parentId] = {
        ...parentBlock,
        childrenIds: [newBlock.id],
        activeChildId: newBlock.id
      };

      setTimeout(() => focusBlock(newBlock.id, fieldToFocus), 10);
      return { ...prev, blocks };
    });
  };

  const handleBlockSplit = (currentBlockId, cursorPosition, field) => {
    setProjectData(prev => {
      const blocks = { ...prev.blocks };
      const currentBlock = blocks[currentBlockId];
      
      const targetText = currentBlock[field === 'outline' ? 'outlineText' : 'storyText'] || '';
      const beforeText = targetText.substring(0, cursorPosition);
      const afterText = targetText.substring(cursorPosition);
      
      const updatedCurrentBlock = { ...currentBlock };
      const newBlock = createNewBlock();
      
      if (field === 'outline') {
        updatedCurrentBlock.outlineText = beforeText;
        newBlock.outlineText = afterText;
        newBlock.storyText = ''; 
      } else {
        updatedCurrentBlock.storyText = beforeText;
        newBlock.storyText = afterText;
        newBlock.outlineText = ''; 
      }
      
      newBlock.childrenIds = [...currentBlock.childrenIds];
      newBlock.activeChildId = currentBlock.activeChildId;
      
      updatedCurrentBlock.childrenIds = [newBlock.id];
      updatedCurrentBlock.activeChildId = newBlock.id;
      
      blocks[currentBlockId] = updatedCurrentBlock;
      blocks[newBlock.id] = newBlock;

      setTimeout(() => focusBlock(newBlock.id, field), 10);
      return { ...prev, blocks };
    });
  };

  const handleBlockMerge = (currentBlockId, field) => {
    setProjectData(prev => {
      const blocks = { ...prev.blocks };
      const currentBlock = blocks[currentBlockId];
      
      const parentBlock = findParent(currentBlockId, blocks);
      if (!parentBlock) return prev;

      const cursorTarget = (parentBlock[field === 'outline' ? 'outlineText' : 'storyText'] || '').length;

      const updatedParent = {
        ...parentBlock,
        outlineText: (parentBlock.outlineText || '') + (parentBlock.outlineText && currentBlock.outlineText ? '\n' : '') + (currentBlock.outlineText || ''),
        storyText: (parentBlock.storyText || '') + (currentBlock.storyText || ''),
        childrenIds: [...currentBlock.childrenIds],
        activeChildId: currentBlock.activeChildId
      };

      blocks[parentBlock.id] = updatedParent;

      setTimeout(() => {
        const el = document.getElementById(`block-${parentBlock.id}-${field}`);
        if (el) {
          el.focus();
          el.setSelectionRange(cursorTarget, cursorTarget);
        }
      }, 10);

      return { ...prev, blocks };
    });
  };

  const handleBranchCreate = (targetParentId) => {
    if (!targetParentId) {
      alert("Cannot branch the root block directly. Branch from a child block instead.");
      return;
    }
    setProjectData(prev => {
      const blocks = { ...prev.blocks };
      const parentBlock = blocks[targetParentId];
      if (!parentBlock) return prev;
      
      const newBranchBlock = createNewBlock('', '');
      
      blocks[newBranchBlock.id] = newBranchBlock;
      blocks[targetParentId] = {
        ...parentBlock,
        childrenIds: [...parentBlock.childrenIds, newBranchBlock.id],
        activeChildId: newBranchBlock.id
      };

      setTimeout(() => focusBlock(newBranchBlock.id, 'story'), 10);
      return { ...prev, blocks };
    });
  };

  const switchBranch = (parentId, childId) => {
    updateBlock(parentId, { activeChildId: childId });
  };

  const focusBlock = (id, field, cursorPosition = 'end') => {
    if (mainView !== 'story') return; // Don't focus if map is active
    setFocusedBlock({ id, field });
    setTimeout(() => {
      const el = document.getElementById(`block-${id}-${field}`);
      if (el) {
        el.focus();
        if (cursorPosition === 'start') el.setSelectionRange(0, 0);
        else el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 10);
  };

  const handleNavigate = (targetIndex, field, cursorPosition) => {
    if (targetIndex >= 0 && targetIndex < activePath.length) {
      focusBlock(activePath[targetIndex].id, field, cursorPosition);
    }
  };

  const handleTabNavigate = (currentIndex, currentField, isShift) => {
    if (!isShift) {
      if (currentField === 'outline') focusBlock(activePath[currentIndex].id, 'story');
      else {
        if (currentIndex < activePath.length - 1) focusBlock(activePath[currentIndex + 1].id, 'outline');
        else appendNewBlock(activePath[currentIndex].id, 'outline');
      }
    } else {
      if (currentField === 'story') focusBlock(activePath[currentIndex].id, 'outline');
      else {
        if (currentIndex > 0) focusBlock(activePath[currentIndex - 1].id, 'story');
      }
    }
  };

  // --- Concept Handlers ---
  const handleConceptClick = (conceptId) => {
    const jumpToConcept = () => {
      setActiveTab('concepts');
      setSelectedConceptId(conceptId);
      
      if (conceptFilter) setConceptFilter('');

      setTimeout(() => {
        const el = document.getElementById(`concept-${conceptId}`);
        if (el && conceptsTextareaRef.current) {
          const container = conceptsTextareaRef.current.parentElement.parentElement;
          container.scrollTo({ top: el.offsetTop - 50, behavior: 'smooth' });
          conceptsTextareaRef.current.focus();
        }
      }, 100);
    };

    if (!isPanelOpen) {
      setIsPanelOpen(true);
      setTimeout(jumpToConcept, 50); 
    } else {
      jumpToConcept();
    }
  };

  const handleAddConcept = () => {
    if (viewingConceptVersion) return;
    if (conceptFilter) setConceptFilter('');
    const newTemplate = "\n\n# New Concept\n";
    const newText = (projectData.conceptsText || '').trimEnd() + newTemplate;
    setProjectData(prev => ({
       ...prev,
       conceptsText: newText,
       concepts: parseConceptsText(newText)
    }));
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
    const currentConceptsStr = projectData.conceptsText;

    const prompt = `Review the current Concept Database against the provided Story Text.
Your task is to update the Concept Database by:
1. Fixing any errors in descriptions based on the story.
2. Removing concepts that are NEVER mentioned or implied in the story.
3. Adding missing concepts (key characters, locations, items) that appear in the story but aren't in the database.
4. Adding missing aliases (nicknames, alternate names used in the text) to existing concepts.
Do not change concepts unnecessarily if they are accurate.

Story Text:
${fullStory || "(Story is currently empty)"}

Current Concept Database:
${currentConceptsStr || "(Database is currently empty)"}`;

    const schema = {
        type: "OBJECT",
        properties: {
            reviewedConcepts: {
                type: "ARRAY",
                items: {
                    type: "OBJECT",
                    properties: {
                        name: { type: "STRING" },
                        description: { type: "STRING" },
                        category: { type: "STRING" },
                        aliases: { type: "ARRAY", items: { type: "STRING" } }
                    },
                    required: ["name", "description"]
                }
            }
        },
        required: ["reviewedConcepts"]
    };

    const response = await generateAIResponse(prompt, "You are a precise narrative consistency assistant.", schema);

    if (response && response.reviewedConcepts && Array.isArray(response.reviewedConcepts)) {
        let newConceptsText = response.reviewedConcepts.map(c => {
            let text = `# ${c.name}\n${c.description}`;
            if (c.category) text += ` #${c.category.replace(/\s+/g, '_')}`;
            if (c.aliases && c.aliases.length > 0) {
                text += ` ${c.aliases.map(a => a.includes(' ') ? `@[${a}]` : `@${a}`).join(' ')}`;
            }
            return text;
        }).join('\n\n');

        const newConcepts = parseConceptsText(newConceptsText);
        const oldConcepts = projectData.concepts;
        
        const added = [];
        const edited = [];
        const deleted = [];

        Object.keys(newConcepts).forEach(k => {
            if (!oldConcepts[k]) added.push(newConcepts[k].name);
            else {
                const oldC = oldConcepts[k];
                const newC = newConcepts[k];
                const oldAliases = (oldC.aliases || []).slice().sort().join(',');
                const newAliases = (newC.aliases || []).slice().sort().join(',');
                if (oldC.description !== newC.description || oldC.category !== newC.category || oldAliases !== newAliases) {
                    edited.push(newC.name);
                }
            }
        });

        Object.keys(oldConcepts).forEach(k => {
            if (!newConcepts[k]) deleted.push(oldConcepts[k].name);
        });

        const versionSnapshot = {
            id: generateId(),
            timestamp: Date.now(),
            text: newConceptsText,
            changes: { added, edited, deleted }
        };

        setProjectData(prev => ({
            ...prev,
            conceptsText: newConceptsText,
            concepts: newConcepts,
            conceptVersions: [versionSnapshot, ...(prev.conceptVersions || [])]
        }));
        
        setRecentReviewChanges({ added, edited, deleted });
        setViewingConceptVersion(null); 
        setConceptFilter('');
    }
    setIsReviewingConcepts(false);
  };

  // --- AI Generation & Smart Targeting ---
  const handleAIGeneration = async (blockId, reqMode = 'wand', isGhost = false, count = 3) => {
    if (generatingState.ids.length > 0) return; 
    
    const existingConceptsStr = Object.values(projectData.concepts).map(c => c.name).join(', ');
    const existingConceptsPrompt = existingConceptsStr ? `\n\nExisting Concepts (DO NOT include these in newConcepts): ${existingConceptsStr}` : "";

    const sysPrompt = [
        "You are a professional fiction writing assistant.",
        projectData.guides.overall ? `Overall Guide / Tone:\n${projectData.guides.overall}` : "",
        projectData.guides.chapter ? `Chapter Guide:\n${projectData.guides.chapter}` : ""
    ].filter(Boolean).join("\n\n");

    let newBlocksDict = { ...projectData.blocks };
    const sourceBlock = newBlocksDict[blockId];
    const sourceParent = findParent(blockId, newBlocksDict);
    const currentParentId = sourceParent ? sourceParent.id : null;

    let targetBlockIds = []; 
    let generationType = 'both'; 

    let promptContextPath = [];
    let promptTargetOutline = "";
    let textToRewrite = "";

    if (reqMode === 'fill-missing-stories' || reqMode === 'wand') {
        const blockIndex = activePath.findIndex(b => b.id === blockId);
        const blocksToFill = activePath.slice(0, blockIndex + 1).filter(b => !b.storyText?.trim());

        const shouldBatchFill = reqMode === 'fill-missing-stories' 
            ? blocksToFill.length > 0 
            : (blocksToFill.length > 1 || (blocksToFill.length === 1 && (isGhost || blocksToFill[0].id !== blockId)));

        if (shouldBatchFill) {
            targetBlockIds = blocksToFill.map(b => b.id);
            setGeneratingState({ ids: targetBlockIds, type: 'story' });

            const contextText = activePath.slice(0, blockIndex + 1).map(b => `Outline: ${b.outlineText || 'None'}\nStory: ${b.storyText || 'None'}`).join('\n\n---\n\n');
            const conceptsContentPrompt = getRelevantConceptsPrompt(contextText, projectData.concepts);

            const prompt = `Based on the following story context, fill in the missing story text for the empty blocks. You must provide exactly ${blocksToFill.length} story paragraphs, corresponding sequentially to each empty block. If an outline is provided, follow it; if not, organically continue the story. Do not invent new outlines, only write the story prose.\n\nContext:\n${contextText}${conceptsContentPrompt}${existingConceptsPrompt}`;

            const schema = {
                type: "OBJECT",
                properties: {
                    storyBeats: { type: "ARRAY", items: { type: "STRING" } },
                    newConcepts: conceptsSchema
                },
                required: ["storyBeats", "newConcepts"]
            };

            const response = await generateAIResponse(prompt, sysPrompt, schema);

            if (response && response.storyBeats) {
                if (conceptFilter) setConceptFilter('');
                
                setProjectData(prev => {
                    const blocks = { ...prev.blocks };
                    
                    let newConceptsText = prev.conceptsText || '';
                    if (response.newConcepts && response.newConcepts.length > 0) {
                         const existingNames = new Set(Object.values(prev.concepts).flatMap(c => [c.name.toLowerCase(), ...(c.aliases || []).map(a => a.toLowerCase())]));

                         response.newConcepts.forEach(concept => {
                           if (concept.name && !existingNames.has(concept.name.toLowerCase())) {
                               newConceptsText += `\n\n# ${concept.name}\n${concept.description}`;
                               if (concept.category) newConceptsText += ` #${concept.category.replace(/\s+/g, '_')}`;
                               existingNames.add(concept.name.toLowerCase());
                           }
                         });
                    }

                    targetBlockIds.forEach((id, idx) => {
                        if (response.storyBeats[idx]) {
                            blocks[id] = { ...blocks[id], storyText: response.storyBeats[idx] };
                        }
                    });

                    return { ...prev, blocks, conceptsText: newConceptsText.trimStart(), concepts: parseConceptsText(newConceptsText) };
                });
            }
            setGeneratingState({ ids: [], type: null });
            
            setTimeout(() => focusBlock(targetBlockIds[targetBlockIds.length - 1], 'story', 'end'), 100);
            return;
        } else if (reqMode === 'fill-missing-stories') {
            reqMode = 'story-shortcut';
        }
    }

    if (reqMode === 'rewrite-outline' || reqMode === 'rewrite-story') {
        targetBlockIds = [blockId];
        generationType = reqMode;
        promptContextPath = getPathTo(blockId, newBlocksDict).slice(0, -1); 
        textToRewrite = reqMode === 'rewrite-outline' ? sourceBlock.outlineText : sourceBlock.storyText;
    } else if (reqMode === 'expand-outline') {
        targetBlockIds = [blockId];
        generationType = 'expand-outline';
        promptContextPath = getPathTo(blockId, newBlocksDict).slice(0, -1);
        textToRewrite = sourceBlock.outlineText;
    } else if (reqMode === 'regenerate-outline' || reqMode === 'regenerate-story') {
        if (!currentParentId) {
            alert("Cannot branch the root block directly. Please branch a child block instead.");
            return;
        }
        const newBlock = createNewBlock(reqMode === 'regenerate-story' ? sourceBlock.outlineText : '', '');
        newBlocksDict[newBlock.id] = newBlock;
        const pBlock = newBlocksDict[currentParentId];
        newBlocksDict[currentParentId] = { ...pBlock, childrenIds: [...pBlock.childrenIds, newBlock.id], activeChildId: newBlock.id };
        
        targetBlockIds = [newBlock.id];
        generationType = reqMode === 'regenerate-outline' ? 'outline' : 'story';
        promptTargetOutline = reqMode === 'regenerate-story' ? sourceBlock.outlineText : "";
        promptContextPath = getPathTo(currentParentId, newBlocksDict);
    } else if (isGhost) {
        const newBlock = createNewBlock('', '');
        newBlock.childrenIds = [...sourceBlock.childrenIds];
        newBlock.activeChildId = sourceBlock.activeChildId;
        newBlocksDict[newBlock.id] = newBlock;
        newBlocksDict[blockId] = { ...sourceBlock, childrenIds: [newBlock.id], activeChildId: newBlock.id };

        targetBlockIds = [newBlock.id];
        
        if (reqMode === 'multiple-outlines') generationType = 'multiple-outlines';
        else if (reqMode === 'outline-shortcut') generationType = 'outline';
        else generationType = 'both';
        
        promptContextPath = getPathTo(blockId, newBlocksDict); 

        if (reqMode === 'multiple-outlines') {
            let currParent = newBlock.id;
            for(let i=1; i < count; i++) {
                const nextBlock = createNewBlock('', '');
                nextBlock.childrenIds = [...newBlocksDict[currParent].childrenIds];
                nextBlock.activeChildId = newBlocksDict[currParent].activeChildId;
                newBlocksDict[nextBlock.id] = nextBlock;
                newBlocksDict[currParent] = { ...newBlocksDict[currParent], childrenIds: [nextBlock.id], activeChildId: nextBlock.id };
                currParent = nextBlock.id;
                targetBlockIds.push(nextBlock.id);
            }
        }
    } else {
        const hasOutline = !!sourceBlock.outlineText?.trim();
        const hasStory = !!sourceBlock.storyText?.trim();

        if (reqMode === 'outline-shortcut') {
            if (!hasOutline) {
                targetBlockIds = [sourceBlock.id];
                generationType = 'outline';
                promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : [];
            } else {
                const newAIBlock = createNewBlock('', '');
                newAIBlock.childrenIds = [...sourceBlock.childrenIds];
                newAIBlock.activeChildId = sourceBlock.activeChildId;
                newBlocksDict[newAIBlock.id] = newAIBlock;

                if (currentParentId) {
                    const pBlock = newBlocksDict[currentParentId];
                    newBlocksDict[currentParentId] = { ...pBlock, childrenIds: [...pBlock.childrenIds, newAIBlock.id], activeChildId: newAIBlock.id };
                    targetBlockIds = [newAIBlock.id];
                } else {
                    targetBlockIds = [sourceBlock.id]; 
                }
                generationType = 'outline';
                promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : [];
            }
        } else if (reqMode === 'story-shortcut' || reqMode === 'wand') {
            if (!hasStory) {
                targetBlockIds = [sourceBlock.id];
                if (hasOutline) {
                    generationType = 'story';
                    promptTargetOutline = sourceBlock.outlineText;
                } else {
                    generationType = 'both';
                }
                promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : [];
            } else {
                const newAIBlock = createNewBlock(sourceBlock.outlineText || '', ''); 
                newAIBlock.childrenIds = [...sourceBlock.childrenIds];
                newAIBlock.activeChildId = sourceBlock.activeChildId;
                newBlocksDict[newAIBlock.id] = newAIBlock;

                if (currentParentId) {
                    const pBlock = newBlocksDict[currentParentId];
                    newBlocksDict[currentParentId] = { ...pBlock, childrenIds: [...pBlock.childrenIds, newAIBlock.id], activeChildId: newAIBlock.id };
                    targetBlockIds = [newAIBlock.id];
                } else {
                    targetBlockIds = [sourceBlock.id]; 
                }
                
                if (hasOutline) {
                    generationType = 'story';
                    promptTargetOutline = sourceBlock.outlineText;
                } else {
                    generationType = 'both';
                }
                promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : [];
            }
        } else if (reqMode === 'multiple-outlines') {
            generationType = 'multiple-outlines';
            let firstTargetId;

            if (!hasOutline && !hasStory) {
                firstTargetId = sourceBlock.id;
                promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : [];
            } else {
                const newAIBlock = createNewBlock('', '');
                newAIBlock.childrenIds = [...sourceBlock.childrenIds];
                newAIBlock.activeChildId = sourceBlock.activeChildId;
                newBlocksDict[newAIBlock.id] = newAIBlock;

                if (currentParentId) {
                    const pBlock = newBlocksDict[currentParentId];
                    newBlocksDict[currentParentId] = { ...pBlock, childrenIds: [...pBlock.childrenIds, newAIBlock.id], activeChildId: newAIBlock.id };
                    firstTargetId = newAIBlock.id;
                } else {
                    firstTargetId = sourceBlock.id;
                }
                promptContextPath = currentParentId ? getPathTo(currentParentId, newBlocksDict) : [];
            }

            targetBlockIds = [firstTargetId];
            let currParent = firstTargetId;
            for(let i=1; i < count; i++) {
                const nextBlock = createNewBlock('', '');
                nextBlock.childrenIds = [...newBlocksDict[currParent].childrenIds];
                nextBlock.activeChildId = newBlocksDict[currParent].activeChildId;
                newBlocksDict[nextBlock.id] = nextBlock;
                newBlocksDict[currParent] = { ...newBlocksDict[currParent], childrenIds: [nextBlock.id], activeChildId: nextBlock.id };
                currParent = nextBlock.id;
                targetBlockIds.push(nextBlock.id);
            }
        }
    }

    setGeneratingState({ ids: targetBlockIds, type: generationType });
    setProjectData(prev => ({ ...prev, blocks: newBlocksDict }));

    const contextText = promptContextPath.slice(-10).map(b => `Outline: ${b.outlineText || 'None'}\nStory: ${b.storyText || 'None'}`).join('\n\n---\n\n'); 
    const combinedSearchText = `${contextText} ${textToRewrite || ''} ${promptTargetOutline || ''}`;
    const conceptsContentPrompt = getRelevantConceptsPrompt(combinedSearchText, projectData.concepts);

    let prompt = "";
    let schema = {};

    if (generationType === 'rewrite-outline') {
        prompt = `Rewrite the following outline beat to be more detailed and engaging, while maintaining the exact same core events and preserving any existing character/location names.${conceptsContentPrompt}${existingConceptsPrompt}\n\nContext:\n${contextText}\n\nOutline Beat to Rewrite:\n${textToRewrite}`;
        schema = {
            type: "OBJECT",
            properties: { outlineBeat: { type: "STRING" }, newConcepts: conceptsSchema },
            required: ["outlineBeat", "newConcepts"]
        };
    } else if (generationType === 'expand-outline') {
        prompt = `Expand the following outline beat into a more detailed sequence of multiple smaller outline beats. Fill in logical details to complete the sequence. Do not write the story text, only the outlines. Let the sequence be as long as logically necessary to cover the original beat's intent.${conceptsContentPrompt}${existingConceptsPrompt}\n\nContext:\n${contextText}\n\nOutline Beat to Expand:\n${textToRewrite}`;
        schema = {
            type: "OBJECT",
            properties: { outlineBeats: { type: "ARRAY", items: { type: "STRING" } }, newConcepts: conceptsSchema },
            required: ["outlineBeats", "newConcepts"]
        };
    } else if (generationType === 'rewrite-story') {
        prompt = `Rewrite the following story paragraph to improve its prose, flow, and emotional impact, while keeping the same sequence of events. Maintain the existing tone and style.${conceptsContentPrompt}${existingConceptsPrompt}\n\nContext:\n${contextText}\n\nStory Paragraph to Rewrite:\n${textToRewrite}`;
        schema = {
            type: "OBJECT",
            properties: { text: { type: "STRING" }, newConcepts: conceptsSchema },
            required: ["text", "newConcepts"]
        };
    } else if (generationType === 'story') {
        prompt = `Based on the following story context, write the story text for the provided target outline beat. Do not invent a new outline beat, just flesh out the target beat. If you invent any new characters, locations, or important items in this new paragraph, list them in the newConcepts array.${conceptsContentPrompt}${existingConceptsPrompt}\n\nContext:\n${contextText}\n\nTarget Outline Beat:\n${promptTargetOutline}`;
        schema = {
            type: "OBJECT",
            properties: { text: { type: "STRING" }, newConcepts: conceptsSchema },
            required: ["text", "newConcepts"]
        };
    } else if (generationType === 'both') {
         prompt = `Based on the following story context, write the next block. Include a short outlineBeat that summarizes the event, and the actual story text. If you invent any new characters, locations, or important items in this new paragraph, list them in the newConcepts array.${conceptsContentPrompt}${existingConceptsPrompt}\n\nContext:\n${contextText}`;
         schema = {
            type: "OBJECT",
            properties: { outlineBeat: { type: "STRING" }, text: { type: "STRING" }, newConcepts: conceptsSchema },
            required: ["outlineBeat", "text", "newConcepts"]
        };
    } else if (generationType === 'outline') {
         prompt = `Based on the following story context, write the next outline beat. Do not write the story text, only the outline. If you invent any new characters, locations, or important items, list them in the newConcepts array.${conceptsContentPrompt}${existingConceptsPrompt}\n\nContext:\n${contextText}`;
         schema = {
            type: "OBJECT",
            properties: { outlineBeat: { type: "STRING" }, newConcepts: conceptsSchema },
            required: ["outlineBeat", "newConcepts"]
        };
    } else if (generationType === 'multiple-outlines') {
        prompt = `Based on the following story context, generate the next ${count} outline beats. Do not write the story text, only the outlines. If you invent any new characters/locations, list them in the newConcepts array.${conceptsContentPrompt}${existingConceptsPrompt}\n\nContext:\n${contextText}`;
        schema = {
            type: "OBJECT",
            properties: { outlineBeats: { type: "ARRAY", items: { type: "STRING" } }, newConcepts: conceptsSchema },
            required: ["outlineBeats", "newConcepts"]
        };
    }
    
    const response = await generateAIResponse(prompt, sysPrompt, schema);
    
    if (response) {
      setProjectData(prev => {
        const blocks = { ...prev.blocks };
        
        let newConceptsText = prev.conceptsText || '';
        if (response.newConcepts && response.newConcepts.length > 0) {
            const existingNames = new Set(Object.values(prev.concepts).flatMap(c => [c.name.toLowerCase(), ...(c.aliases || []).map(a => a.toLowerCase())]));

            response.newConcepts.forEach(concept => {
              if (concept.name && !existingNames.has(concept.name.toLowerCase())) {
                  newConceptsText += `\n\n# ${concept.name}\n${concept.description}`;
                  if (concept.category) newConceptsText += ` #${concept.category.replace(/\s+/g, '_')}`;
                  existingNames.add(concept.name.toLowerCase());
              }
            });
        }

        if (generationType === 'rewrite-outline') {
            const targetId = targetBlockIds[0];
            blocks[targetId] = { ...blocks[targetId], outlineText: response.outlineBeat || '' };
        } else if (generationType === 'expand-outline') {
            const beats = response.outlineBeats || [];
            if (beats.length > 0) {
                // If it's the root block, we modify in place. If it's a child, we branch.
                if (!currentParentId) {
                    blocks[blockId].outlineText = beats[0];
                    const newChain = beats.slice(1).map(beat => createNewBlock(beat, ''));
                    if (newChain.length > 0) {
                        for (let i = 0; i < newChain.length - 1; i++) {
                            newChain[i].childrenIds = [newChain[i+1].id];
                            newChain[i].activeChildId = newChain[i+1].id;
                        }
                        newChain[newChain.length - 1].childrenIds = [...sourceBlock.childrenIds];
                        newChain[newChain.length - 1].activeChildId = sourceBlock.activeChildId;
                        
                        newChain.forEach(b => blocks[b.id] = b);
                        blocks[blockId].childrenIds = [newChain[0].id];
                        blocks[blockId].activeChildId = newChain[0].id;
                        targetBlockIds.splice(0, targetBlockIds.length, blockId, ...newChain.map(b => b.id));
                    } else {
                        targetBlockIds.splice(0, targetBlockIds.length, blockId);
                    }
                } else {
                    const newChain = beats.map(beat => createNewBlock(beat, ''));
                    for (let i = 0; i < newChain.length - 1; i++) {
                        newChain[i].childrenIds = [newChain[i+1].id];
                        newChain[i].activeChildId = newChain[i+1].id;
                    }
                    newChain[newChain.length - 1].childrenIds = [...sourceBlock.childrenIds];
                    newChain[newChain.length - 1].activeChildId = sourceBlock.activeChildId;

                    newChain.forEach(b => blocks[b.id] = b);

                    const pBlock = blocks[currentParentId];
                    blocks[currentParentId] = { ...pBlock, childrenIds: [...pBlock.childrenIds, newChain[0].id], activeChildId: newChain[0].id };
                    
                    targetBlockIds.splice(0, targetBlockIds.length, ...newChain.map(b => b.id));
                }
            }
        } else if (generationType === 'rewrite-story') {
            const targetId = targetBlockIds[0];
            blocks[targetId] = { ...blocks[targetId], storyText: response.text || '' };
        } else if (generationType === 'story') {
            const targetId = targetBlockIds[0];
            blocks[targetId] = { ...blocks[targetId], storyText: response.text || '' };
        } else if (generationType === 'both') {
            const targetId = targetBlockIds[0];
            blocks[targetId] = { ...blocks[targetId], outlineText: response.outlineBeat || '', storyText: response.text || '' };
        } else if (generationType === 'outline') {
            const targetId = targetBlockIds[0];
            blocks[targetId] = { ...blocks[targetId], outlineText: response.outlineBeat || '' };
        } else if (generationType === 'multiple-outlines') {
            targetBlockIds.forEach((id, index) => {
                const beat = response.outlineBeats?.[index] || '';
                blocks[id] = { ...blocks[id], outlineText: beat };
            });
        }
        
        if (conceptFilter) setConceptFilter('');

        return { ...prev, blocks, conceptsText: newConceptsText.trimStart(), concepts: parseConceptsText(newConceptsText) };
      });

      // Target Focus After Generation Completes
      if (generationType === 'outline' || generationType === 'multiple-outlines' || generationType === 'both' || generationType === 'rewrite-outline' || generationType === 'expand-outline') {
          setTimeout(() => focusBlock(targetBlockIds[targetBlockIds.length - 1], 'outline', 'end'), 100);
      } else if (generationType === 'story' || generationType === 'rewrite-story') {
          setTimeout(() => focusBlock(targetBlockIds[targetBlockIds.length - 1], 'story', 'end'), 100);
      }
    }
    
    setGeneratingState({ ids: [], type: null });
  };

  // --- Import/Export ---
  const exportData = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(projectData, null, 2));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute("href", dataStr);
    dlAnchorElem.setAttribute("download", `story_export_${Date.now()}.json`);
    dlAnchorElem.click();
  };

  const importData = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        if (parsed && parsed.blocks && parsed.rootId) {
          if (typeof parsed.conceptsText !== 'string') {
              parsed.conceptsText = Object.values(parsed.concepts || {}).map(c => {
                 let text = `# ${c.name}\n${c.description || ''}`;
                 if (c.category) text += ` #${c.category.replace(/\s+/g, '_')}`;
                 if (c.aliases && c.aliases.length > 0) {
                     text += ` ${c.aliases.map(a => a.includes(' ') ? `@[${a}]` : `@${a}`).join(' ')}`;
                 }
                 return text.trim();
              }).join('\n\n');
              parsed.concepts = parseConceptsText(parsed.conceptsText);
          }
          if (!parsed.conceptVersions) parsed.conceptVersions = [];
          setProjectData(parsed);
        } else {
          alert("Invalid project file.");
        }
      } catch (err) {
        alert("Error parsing JSON file.");
      }
    };
    reader.readAsText(file);
  };

  const lastBlock = activePath[activePath.length - 1];
  const isLastBlockEmpty = lastBlock && !lastBlock.outlineText && !lastBlock.storyText && lastBlock.childrenIds.length === 0;
  const isOutlineEmptyGlobal = activePath.every(b => !b.outlineText?.trim());
  const isStoryEmptyGlobal = activePath.every(b => !b.storyText?.trim());

  return (
    <div className="fixed inset-0 flex bg-neutral-50 text-neutral-900 font-sans overflow-hidden">
      
      {/* Main Editor Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-white relative h-full">
        
        {/* Header */}
        <header className="h-14 border-b border-neutral-200 flex items-center justify-between px-4 md:px-6 bg-white shrink-0 z-20 relative">
          <div className="flex items-center gap-4 w-1/3 min-w-[250px]">
              <div className="flex bg-neutral-100 rounded-md p-0.5 border border-neutral-200 shrink-0">
                <button onClick={() => setMainView('story')} className={`px-2 md:px-3 py-1.5 flex items-center gap-1.5 rounded-sm text-[13px] md:text-sm font-medium transition-colors ${mainView === 'story' ? 'bg-white shadow-sm text-neutral-900' : 'text-neutral-500 hover:text-neutral-700'}`}>
                  <FileText size={14} /> <span className="hidden lg:inline">Story</span>
                </button>
                <button onClick={() => setMainView('graph')} className={`px-2 md:px-3 py-1.5 flex items-center gap-1.5 rounded-sm text-[13px] md:text-sm font-medium transition-colors ${mainView === 'graph' ? 'bg-white shadow-sm text-neutral-900' : 'text-neutral-500 hover:text-neutral-700'}`}>
                  <Network size={14} /> <span className="hidden lg:inline">World Map</span>
                </button>
              </div>
              <input 
                type="text" 
                className="text-[16px] md:text-lg font-semibold bg-transparent border-none outline-none focus:ring-0 truncate w-full"
                value={projectData.title}
                onChange={(e) => setProjectData({...projectData, title: e.target.value})}
                placeholder="Story Title"
              />
          </div>

          <div className="flex items-center space-x-1 md:space-x-2 text-neutral-500">
            {mainView === 'story' && (
                <button onClick={() => setShowOutlines(!showOutlines)} className="p-1.5 md:p-2 hover:bg-neutral-100 rounded-md transition-colors flex items-center space-x-2" title={showOutlines ? "Hide Outlines" : "Show Outlines"}>
                  {showOutlines ? <Columns size={18} className="text-blue-600" /> : <Columns size={18} />}
                  <span className="text-sm font-medium hidden lg:inline">{showOutlines ? 'Dual Pane' : 'Story Only'}</span>
                </button>
            )}
            <div className="w-px h-4 bg-neutral-300 mx-1 md:mx-2"></div>
            <label className="cursor-pointer p-1.5 md:p-2 hover:bg-neutral-100 rounded-md transition-colors" title="Import JSON">
              <Upload size={18} />
              <input type="file" accept=".json" className="hidden" onChange={importData} />
            </label>
            <button onClick={exportData} className="p-1.5 md:p-2 hover:bg-neutral-100 rounded-md transition-colors" title="Export JSON">
              <Download size={18} />
            </button>
            <button onClick={() => setIsPanelOpen(!isPanelOpen)} className={`p-1.5 md:p-2 hover:bg-neutral-100 rounded-md transition-colors ${isPanelOpen ? 'text-blue-600' : ''}`} title="Toggle Side Panel">
              {isPanelOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
            </button>
          </div>
        </header>

        {mainView === 'story' ? (
            /* Unified 2D Scroll Container */
            <div className="flex-1 relative overflow-auto snap-x snap-mandatory scrollbar-none" ref={editorContainerRef} style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
              <div className={`mx-auto flex flex-col min-h-full pb-64 pt-8 md:pt-12 px-0 md:px-12 lg:px-24 transition-all duration-300 ${showOutlines ? 'w-[185vw] md:w-full max-w-5xl' : 'w-full max-w-5xl'}`}>
                
                <style>{`.scrollbar-none::-webkit-scrollbar { display: none; }`}</style>
                
                {/* Grid Container explicitly forcing minimal full height mapping */}
                <div className={`flex-1 grid w-full relative content-start ${showOutlines ? 'grid-cols-[85vw_100vw] md:grid-cols-[minmax(250px,1fr)_2fr]' : 'grid-cols-[100vw] md:grid-cols-1'}`}>
                    
                    {/* Vertical Line on Desktop - Absolute positioned to perfectly divide the minmax(250px, 1fr) and 2fr columns */}
                    {showOutlines && (
                       <div className="absolute top-0 bottom-0 w-px bg-neutral-200 hidden md:block z-0 pointer-events-none" style={{ left: 'max(250px, 33.333333%)' }}></div>
                    )}

                    {activePath.map((block, index) => {
                      const parentBlock = findParent(block.id, projectData.blocks);
                      const siblings = parentBlock ? parentBlock.childrenIds : [];
                      const currentSiblingIndex = siblings.indexOf(block.id);

                      return (
                        <BlockRow 
                          key={block.id}
                          block={block}
                          index={index}
                          isFirst={index === 0}
                          activePathLength={activePath.length}
                          siblings={siblings}
                          currentSiblingIndex={currentSiblingIndex}
                          parentBlockId={parentBlock ? parentBlock.id : null}
                          concepts={projectData.concepts}
                          showOutlines={showOutlines}
                          isPanelOpen={isPanelOpen}
                          isOutlineEmptyGlobal={isOutlineEmptyGlobal}
                          isStoryEmptyGlobal={isStoryEmptyGlobal}
                          focusedField={focusedBlock.id === block.id ? focusedBlock.field : null}
                          generatingState={generatingState}
                          dragState={dragState}
                          setDragState={setDragState}
                          onFocus={(field) => setFocusedBlock({ id: block.id, field })}
                          onTab={(field, isShift) => handleTabNavigate(index, field, isShift)}
                          onNavigate={handleNavigate}
                          onChangeOutline={(outlineText) => updateBlock(block.id, { outlineText })}
                          onChangeStory={(storyText) => updateBlock(block.id, { storyText })}
                          onSplit={(cursorPos, field) => handleBlockSplit(block.id, cursorPos, field)}
                          onMerge={(field) => handleBlockMerge(block.id, field)}
                          onBranch={handleBranchCreate}
                          onSwitchBranch={switchBranch}
                          onAIRequest={handleAIGeneration}
                          onConceptClick={handleConceptClick}
                        />
                      );
                    })}

                    {/* Ghost Block */}
                    {!isLastBlockEmpty && lastBlock && generatingState.ids.length === 0 && (
                      <GhostRow 
                         lastBlockId={lastBlock.id} 
                         showOutlines={showOutlines} 
                         onAIRequest={(mode, count) => handleAIGeneration(lastBlock.id, mode, true, count)}
                         onAppend={() => appendNewBlock(lastBlock.id, 'story')}
                      />
                    )}
                </div>
              </div>
            </div>
        ) : (
            <ConceptGraph concepts={projectData.concepts} onConceptClick={handleConceptClick} />
        )}
      </div>

      {/* RIGHT: Sidebar Panels */}
      {isPanelOpen && (
        <div className="w-80 bg-neutral-50 border-l border-neutral-200 flex flex-col shrink-0 absolute md:relative right-0 top-14 md:top-0 bottom-0 z-30 shadow-xl md:shadow-none transition-transform">
          
          <div className="flex border-b border-neutral-200 bg-neutral-100 shrink-0">
            <TabButton active={activeTab === 'concepts'} onClick={() => setActiveTab('concepts')} icon={<BookOpen size={16}/>} label="Concepts" />
            <TabButton active={activeTab === 'guides'} onClick={() => setActiveTab('guides')} icon={<Settings size={16}/>} label="Guides" />
          </div>

          {activeTab === 'concepts' && (
            <div className="flex-1 flex flex-col relative min-h-0 bg-white group/editor">
              
              {/* Filter Bar & Action Menu */}
              <div className="flex gap-2 p-3 border-b border-neutral-100 shrink-0 bg-white sticky top-0 z-40 items-center">
                <select 
                   className="text-sm bg-neutral-50 border border-neutral-200 rounded-md p-1.5 focus:outline-none focus:ring-1 focus:ring-blue-400 max-w-[125px] truncate cursor-pointer text-neutral-700 font-medium"
                   value={viewingConceptVersion || 'latest'}
                   onChange={e => setViewingConceptVersion(e.target.value === 'latest' ? null : e.target.value)}
                >
                   <option value="latest">Latest Draft</option>
                   {(projectData.conceptVersions || []).map((v, i) => (
                       <option key={v.id} value={v.id}>Review {projectData.conceptVersions.length - i}</option>
                   ))}
                </select>
                <div className="relative flex-1">
                  <input 
                    type="text"
                    placeholder="Filter (e.g. #character)"
                    value={conceptFilter}
                    onChange={(e) => setConceptFilter(e.target.value)}
                    className="w-full pl-7 pr-7 py-1.5 bg-neutral-50 border border-neutral-200 rounded-md text-[13px] outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400 transition-all"
                  />
                  <div className="absolute left-2 top-2 text-neutral-400">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                  </div>
                  {conceptFilter && (
                     <button onClick={() => setConceptFilter('')} className="absolute right-2 top-2 text-neutral-400 hover:text-neutral-700 transition-colors">
                       <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                     </button>
                  )}
                </div>
                <button
                    onClick={handleReviewConcepts}
                    disabled={isReviewingConcepts || !!viewingConceptVersion}
                    className="flex items-center justify-center p-1.5 bg-blue-50 text-blue-600 rounded-md hover:bg-blue-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Review & Sync Concepts with Story Text"
                >
                    {isReviewingConcepts ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                </button>
              </div>

              {/* Version History / Review Results Banner */}
              {viewingConceptVersion && (
                <div className="bg-neutral-100 text-neutral-700 p-3 text-sm flex flex-col gap-1 border-b border-neutral-200 shrink-0">
                   <div className="font-semibold mb-1 text-neutral-900">Viewing Past Review (Read-Only)</div>
                   {(() => {
                      const v = projectData.conceptVersions.find(v => v.id === viewingConceptVersion);
                      if (!v || !v.changes) return null;
                      return (
                        <div className="text-[13px] space-y-0.5">
                           {v.changes.added.length > 0 && <div><span className="font-medium text-green-700">Added:</span> {v.changes.added.join(', ')}</div>}
                           {v.changes.edited.length > 0 && <div><span className="font-medium text-amber-700">Edited:</span> {v.changes.edited.join(', ')}</div>}
                           {v.changes.deleted.length > 0 && <div><span className="font-medium text-red-700">Deleted:</span> {v.changes.deleted.join(', ')}</div>}
                           {v.changes.added.length === 0 && v.changes.edited.length === 0 && v.changes.deleted.length === 0 && <div className="text-neutral-500 italic">No changes were necessary during this sync.</div>}
                        </div>
                      )
                   })()}
                </div>
              )}
              {!viewingConceptVersion && recentReviewChanges && (
                <div className="bg-blue-50 text-blue-900 p-3 text-sm flex flex-col gap-1 border-b border-blue-100 relative shrink-0">
                   <button onClick={() => setRecentReviewChanges(null)} className="absolute top-2 right-2 p-1 text-blue-400 hover:text-blue-700 rounded-full transition-colors"><X size={14}/></button>
                   <div className="font-semibold mb-1 pr-6">Review Complete</div>
                   <div className="text-[13px] space-y-0.5">
                      {recentReviewChanges.added.length > 0 && <div><span className="font-medium text-green-700">Added:</span> {recentReviewChanges.added.join(', ')}</div>}
                      {recentReviewChanges.edited.length > 0 && <div><span className="font-medium text-amber-700">Edited:</span> {recentReviewChanges.edited.join(', ')}</div>}
                      {recentReviewChanges.deleted.length > 0 && <div><span className="font-medium text-red-700">Deleted:</span> {recentReviewChanges.deleted.join(', ')}</div>}
                      {recentReviewChanges.added.length === 0 && recentReviewChanges.edited.length === 0 && recentReviewChanges.deleted.length === 0 && <div className="text-blue-600 italic">No changes were necessary.</div>}
                   </div>
                </div>
              )}

              {/* Concepts Text Editor Container */}
              <div className="flex-1 relative overflow-y-auto">
                <div className="relative w-full min-h-full">
                    {/* Single Box Syntax Highlight Overlay */}
                    <div className="absolute top-0 left-0 w-full h-full pointer-events-none whitespace-pre-wrap break-words font-sans text-[16px] md:text-[15px] leading-relaxed p-4 pb-32">
                       {renderConceptsHighlight(visibleConceptsText, projectData.concepts, handleConceptClick)}
                    </div>
                    
                    {/* Single Box Interactive Textarea */}
                    <textarea
                       ref={conceptsTextareaRef}
                       value={visibleConceptsText}
                       onChange={handleConceptsChange}
                       readOnly={!!viewingConceptVersion}
                       className={`w-full resize-none overflow-hidden border-none outline-none focus:ring-0 leading-relaxed font-sans text-[16px] md:text-[15px] p-4 pb-32 relative z-10 touch-manipulation bg-transparent text-transparent selection:bg-blue-200/50 ${viewingConceptVersion ? 'caret-transparent' : 'caret-black'}`}
                       spellCheck={false}
                       placeholder="Write naturally...&#10;&#10;# Concept Name&#10;Description of the concept here.&#10;&#10;Tags with #tag and aliases with @alias or @[multi word]."
                    />
                    
                    {/* Floating Add Button for convenience */}
                    {!viewingConceptVersion && (
                       <div className="absolute right-4 bottom-4 opacity-0 group-hover/editor:opacity-100 transition-opacity z-20">
                          <button onClick={handleAddConcept} className="p-3 bg-blue-600 text-white rounded-full shadow-lg hover:bg-blue-700 active:scale-95 transition-all">
                            <Plus size={20} />
                          </button>
                       </div>
                    )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'guides' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-6 bg-neutral-50">
              <div>
                <h3 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider mb-2">Overall Guide</h3>
                <textarea 
                  className="w-full text-[16px] md:text-sm p-3 border border-neutral-200 rounded-md bg-white min-h-[120px] focus:ring-1 focus:ring-blue-500 outline-none"
                  placeholder="Define the core tone, style, and world rules here..."
                  value={projectData.guides.overall}
                  onChange={(e) => setProjectData(prev => ({...prev, guides: {...prev.guides, overall: e.target.value}}))}
                />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider mb-2">Chapter Guide</h3>
                <textarea 
                  className="w-full text-[16px] md:text-sm p-3 border border-neutral-200 rounded-md bg-white min-h-[120px] focus:ring-1 focus:ring-blue-500 outline-none"
                  placeholder="Specific goals or pacing for the current section..."
                  value={projectData.guides.chapter}
                  onChange={(e) => setProjectData(prev => ({...prev, guides: {...prev.guides, chapter: e.target.value}}))}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// --- Sub-Components ---

// Outline Highlighter: Only creates blue font (no underline or bold)
const renderHighlightedText = (text, concepts, onConceptClick) => {
  if (!text) return null;
  if (!concepts) return text;
  
  const conceptValues = Object.values(concepts);
  const searchPhrases = [];
  
  conceptValues.forEach(c => {
    if (c.name && c.name.trim().length > 2) searchPhrases.push({ text: c.name.trim(), id: c.id });
    if (c.aliases) {
      c.aliases.forEach(alias => {
        if (alias && alias.trim().length > 2) searchPhrases.push({ text: alias.trim(), id: c.id });
      });
    }
  });

  if (searchPhrases.length === 0) return text;

  searchPhrases.sort((a, b) => b.text.length - a.text.length);
  
  const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = searchPhrases.map(p => escapeRegExp(p.text)).join('|');
  const regex = new RegExp(`\\b(${pattern})\\b`, 'gi');

  const parts = text.split(regex);

  return parts.map((part, i) => {
    const matchedPhrase = searchPhrases.find(p => p.text.toLowerCase() === part.toLowerCase());
    if (matchedPhrase) {
      return (
        <span 
          key={i} 
          className="font-normal text-blue-600 cursor-pointer transition-colors pointer-events-auto"
          onClick={(e) => {
            e.stopPropagation(); 
            e.preventDefault();
            onConceptClick(matchedPhrase.id);
          }}
          title="Click to view concept"
        >
          {part}
        </span>
      );
    }
    return <span key={i} className="text-neutral-900">{part}</span>;
  });
};

// Advanced Single-Box Syntax Highlighter
const renderConceptsHighlight = (text, conceptsDict, onConceptClick) => {
  if (!text) return null;
  
  // Collect all searchable phrases to link cross-references
  const searchPhrases = [];
  Object.values(conceptsDict).forEach(c => {
    if (c.name && c.name.trim().length > 2) searchPhrases.push({ text: c.name.trim(), id: c.id });
    if (c.aliases) {
      c.aliases.forEach(alias => {
        if (alias && alias.trim().length > 2) searchPhrases.push({ text: alias.trim(), id: c.id });
      });
    }
  });
  searchPhrases.sort((a, b) => b.text.length - a.text.length);

  const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const refPattern = searchPhrases.length > 0 ? `|(\\b(?:${searchPhrases.map(p => escapeRegExp(p.text)).join('|')})\\b)` : '';

  // Order of operations: Headings > Bracket Aliases > Word Aliases > Tags > Cross-refs
  const combinedRegex = new RegExp(
    `(^#\\s+.*?$)|(@\\[.*?\\])|(@[a-zA-Z0-9_-]+)|(#[a-zA-Z0-9_-]+)${refPattern}`,
    'gmi'
  );

  const parts = text.split(combinedRegex).filter(p => p !== undefined && p !== '');

  return parts.map((part, i) => {
    // 1. Concept Name Heading
    if (/^#\s+/.test(part)) {
      const match = part.match(/^(#\s+)(.*)$/);
      const conceptId = match[2].trim().toLowerCase();
      return (
        <span key={i} id={`concept-${conceptId}`}>
          <span className="text-neutral-400 opacity-50">{match[1]}</span>
          <span className="text-blue-600">{match[2]}</span>
        </span>
      );
    }
    // 2. Bracketed Alias @[multi word]
    if (part.startsWith('@[')) {
      return (
        <span key={i} className="text-blue-600">
          <span className="opacity-50">@[</span>
          {part.slice(2, -1)}
          <span className="opacity-50">]</span>
        </span>
      );
    }
    // 3. Single Word Alias @alias
    if (part.startsWith('@')) {
      return (
        <span key={i} className="text-blue-600">
          <span className="opacity-50">@</span>
          {part.slice(1)}
        </span>
      );
    }
    // 4. Tag #tag
    if (part.startsWith('#')) {
      return (
        <span key={i} className="text-neutral-500">
          <span className="opacity-50">#</span>
          {part.slice(1)}
        </span>
      );
    }
    
    // 5. Cross Reference checking
    const matchedRef = searchPhrases.find(p => p.text.toLowerCase() === part.toLowerCase());
    if (matchedRef) {
      return (
        <span 
          key={i} 
          className="text-blue-600 underline decoration-blue-300 underline-offset-2 cursor-pointer pointer-events-auto transition-colors hover:text-blue-800" 
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onConceptClick(matchedRef.id); }}
        >
          {part}
        </span>
      );
    }

    // Default text
    return <span key={i} className="text-neutral-900">{part}</span>;
  });
};

const TabButton = ({ active, onClick, icon, label }) => (
  <button 
    onClick={onClick}
    className={`flex-1 py-3 px-2 text-sm font-medium flex items-center justify-center space-x-2 transition-colors
      ${active ? 'bg-white text-blue-600 border-t-2 border-blue-600 shadow-sm z-10' : 'text-neutral-500 hover:bg-neutral-50 hover:text-neutral-700 border-t-2 border-transparent'}
    `}
  >
    {icon} <span>{label}</span>
  </button>
);

// Grid Row Component managing synchronization natively
const BlockRow = ({ 
  block, index, isFirst, activePathLength, siblings, currentSiblingIndex, parentBlockId, concepts, showOutlines, 
  isPanelOpen, isOutlineEmptyGlobal, isStoryEmptyGlobal, focusedField, generatingState, dragState, setDragState, 
  onFocus, onTab, onNavigate, onChangeOutline, onChangeStory, 
  onSplit, onMerge, onBranch, onSwitchBranch, onAIRequest, onConceptClick
}) => {
  const outlineRef = useRef(null);
  const storyRef = useRef(null);
  const genCountRef = useRef(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [outlineGenCount, setOutlineGenCount] = useState(3);

  const hasOutline = !!block.outlineText?.trim();
  const hasStory = !!block.storyText?.trim();

  const isGeneratingThis = generatingState.ids.includes(block.id);
  const genType = generatingState.type;
  
  const isGeneratingOutline = isGeneratingThis && (genType === 'both' || genType === 'multiple-outlines' || genType === 'outline' || genType === 'rewrite-outline' || genType === 'expand-outline');
  const isGeneratingStory = isGeneratingThis && (genType === 'both' || genType === 'story' || genType === 'rewrite-story');

  const isSelected = dragState.active && index >= Math.min(dragState.startIdx, dragState.currentIdx) && index <= Math.max(dragState.startIdx, dragState.currentIdx);
  const isOutlineSelected = isSelected && dragState.field === 'outline';
  const isStorySelected = isSelected && dragState.field === 'story';

  // Responsive Height Calculation
  useEffect(() => {
    const handleResizeHeights = () => {
      if (outlineRef.current) {
        outlineRef.current.style.height = '0px';
        outlineRef.current.style.height = `${outlineRef.current.scrollHeight}px`;
      }
      if (storyRef.current) {
        storyRef.current.style.height = '0px';
        storyRef.current.style.height = `${storyRef.current.scrollHeight}px`;
      }
    };
    
    handleResizeHeights();
    window.addEventListener('resize', handleResizeHeights);
    return () => window.removeEventListener('resize', handleResizeHeights);
  }, [block.outlineText, block.storyText, showOutlines, isPanelOpen]);

  // Block Document Scroll on Outline Count Hover
  useEffect(() => {
    const el = genCountRef.current;
    if (!el) return;
    const handleWheel = (e) => {
      e.preventDefault();
      setOutlineGenCount(c => Math.max(1, Math.min(10, c + (e.deltaY > 0 ? -1 : 1))));
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const handleKeyDown = (e, field) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      onTab(field, e.shiftKey);
    } else if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      onSplit(e.target.selectionStart, field);
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (field === 'outline') {
        const isEmpty = !block.outlineText || block.outlineText.trim() === '';
        onAIRequest(block.id, isEmpty ? 'multiple-outlines' : 'outline-shortcut');
      } else {
        onAIRequest(block.id, 'fill-missing-stories');
      }
    } else if (e.key === 'Backspace') {
      const text = field === 'outline' ? block.outlineText : block.storyText;
      if (!text || e.target.selectionStart === 0) {
        e.preventDefault();
        onMerge(field);
      }
    } else {
      const isAtStart = e.target.selectionStart === 0;
      const textLen = e.target.value.length;
      const isAtEnd = e.target.selectionEnd === textLen;
      const isCtrl = e.ctrlKey || e.metaKey;

      const shouldNavPrev = (e.key === 'ArrowUp' && (isCtrl || isAtStart)) || (e.key === 'ArrowLeft' && isCtrl && isAtStart);
      const shouldNavNext = (e.key === 'ArrowDown' && (isCtrl || isAtEnd)) || (e.key === 'ArrowRight' && isCtrl && isAtEnd);

      if (shouldNavPrev) {
        e.preventDefault();
        if (e.shiftKey) {
          setDragState({ active: true, startIdx: index, currentIdx: Math.max(0, index - 1), field });
          e.target.blur();
        } else {
          onNavigate(index - 1, field, 'end');
        }
      } else if (shouldNavNext) {
        e.preventDefault();
        if (e.shiftKey) {
          setDragState({ active: true, startIdx: index, currentIdx: Math.min(activePathLength - 1, index + 1), field });
          e.target.blur();
        } else {
          onNavigate(index + 1, field, 'start');
        }
      }
    }
  };

  const isFocused = !!focusedField;

  return (
    <React.Fragment>
      
      {/* OUTLINE COLUMN (Grid Col 1) */}
      {showOutlines && (
        <div 
          className={`col-start-1 snap-start relative flex flex-col pl-8 md:pl-12 pr-4 md:pr-6 py-4 md:py-2 transition-opacity group/outline
            ${isFocused || isMobileMenuOpen ? 'opacity-100' : 'opacity-80 md:opacity-70'}
          `}
        >
          {/* Top-Right Outline Generation Menu */}
          <div 
            className={`absolute right-4 bottom-full mb-1 z-30 flex items-center gap-1 bg-white shadow-md border border-neutral-200 rounded-md p-1 transition-opacity ${isOutlineSelected ? 'opacity-0 pointer-events-none' : 'opacity-0 group-hover/outline:opacity-100'}`}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {hasOutline && <button onClick={() => onAIRequest(block.id, 'rewrite-outline')} className="p-1 text-neutral-400 hover:text-blue-600 rounded" title="Rewrite Outline in-place"><Edit2 size={14}/></button>}
            {hasOutline && <button onClick={() => onAIRequest(block.id, 'expand-outline')} className="p-1 text-neutral-400 hover:text-green-600 rounded" title="Expand into sequence"><Maximize size={14}/></button>}
            {hasOutline && <button onClick={() => onAIRequest(block.id, 'regenerate-outline')} className="p-1 text-neutral-400 hover:text-amber-600 rounded" title="Regenerate Outline (Creates branch)"><GitBranch size={14}/></button>}
            {!hasOutline && (
              <div className="flex items-center" title="Generate Outlines (Scroll to change count)" ref={genCountRef}>
                 <Layers size={14} className="text-purple-600 ml-1 mr-1"/>
                 <input 
                   type="number" 
                   min="1" max="10" 
                   value={outlineGenCount} 
                   onChange={e => setOutlineGenCount(parseInt(e.target.value)||1)}
                   className="w-8 text-xs text-center border border-neutral-200 rounded-sm focus:ring-1 focus:ring-purple-400 p-0 mr-1 h-5"
                 />
                 <button onClick={() => onAIRequest(block.id, 'multiple-outlines', false, outlineGenCount)} className="text-xs font-medium text-purple-600 hover:text-purple-800 px-1 bg-purple-50 rounded-sm h-5">Gen</button>
              </div>
            )}
          </div>

          {/* Gutter Hitbox & Menu */}
          <div 
             className="absolute left-0 top-0 bottom-0 w-8 md:w-12 z-50 cursor-pointer md:cursor-default"
             onClick={(e) => { e.stopPropagation(); setIsMobileMenuOpen(!isMobileMenuOpen); }}
             onMouseEnter={() => setIsHovered(true)} 
             onMouseLeave={() => { setIsHovered(false); setIsMobileMenuOpen(false); }}
          >
             <div className={`absolute left-1 md:left-0 top-3 md:top-2 flex flex-col md:flex-row items-center gap-1 md:space-x-1 bg-white shadow-sm border border-neutral-100 rounded-md p-1 transition-opacity z-30
                ${isHovered || isMobileMenuOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}
             `}>
                <button className="p-1.5 md:p-1 text-neutral-400 hover:text-blue-600 rounded transition-colors hidden md:block" title="Drag block (Visual only)">
                  <GripVertical size={16} />
                </button>
                <button onClick={(e) => { e.stopPropagation(); onBranch(parentBlockId); setIsMobileMenuOpen(false); }} className="p-1.5 md:p-1 text-neutral-400 hover:text-amber-600 rounded transition-colors" title="Branch parallel to this block">
                  <GitBranch size={16} />
                </button>
             </div>
          </div>

          {/* Outline Content */}
          <div className="relative w-full flex-1">
             
             {/* Visual Layer - Contains Concepts. Completely ignores normal pointer events so Textarea receives focus */}
             <div className={`absolute top-0 left-0 w-full h-full z-20 pointer-events-none whitespace-pre-wrap break-words font-sans text-[16px] md:text-sm leading-relaxed p-0 m-0 ${isOutlineSelected ? 'text-blue-900/50' : ''}`}>
               {block.outlineText ? renderHighlightedText(block.outlineText, concepts, onConceptClick) : <span className={`text-neutral-300 italic transition-opacity ${isOutlineEmptyGlobal && isFirst ? 'opacity-100' : (focusedField === 'outline' ? 'opacity-50' : 'opacity-0 group-hover/outline:opacity-100')}`}>Add outline...</span>}
             </div>
             
             {/* Interactive Textarea Layer - Positioned directly underneath with invisible text and visible caret */}
             <textarea
               id={`block-${block.id}-outline`}
               ref={outlineRef}
               value={block.outlineText || ''}
               onChange={(e) => onChangeOutline(e.target.value)}
               onFocus={() => onFocus('outline')}
               onKeyDown={(e) => handleKeyDown(e, 'outline')}
               onMouseDown={(e) => {
                 if (e.shiftKey && dragState.startIdx !== null && dragState.field === 'outline') {
                     e.preventDefault(); setDragState(prev => ({ ...prev, active: true, currentIdx: index })); e.target.blur();
                 } else setDragState({ active: false, startIdx: index, currentIdx: index, field: 'outline' });
               }}
               onMouseEnter={(e) => {
                 if (e.buttons === 1 && dragState.startIdx !== null && dragState.field === 'outline') {
                     setDragState(prev => ({ ...prev, active: true, currentIdx: index })); e.target.blur(); 
                 }
               }}
               disabled={isGeneratingOutline}
               className={`w-full resize-none overflow-hidden border-none outline-none focus:ring-0 leading-relaxed font-sans text-[16px] md:text-sm p-0 m-0 relative z-10 touch-manipulation 
                 ${isOutlineSelected ? 'bg-blue-100 rounded text-transparent caret-transparent selection:bg-transparent' : focusedField === 'outline' ? 'bg-transparent text-transparent caret-black selection:bg-blue-200/50' : 'bg-transparent text-transparent caret-transparent selection:bg-transparent'}
               `}
               rows={1}
               spellCheck={false}
             />

             {isGeneratingOutline && (
               <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-30 flex items-center justify-center rounded-md pointer-events-none">
                  <Loader2 className="animate-spin text-purple-500" size={20} />
               </div>
             )}
          </div>

          {/* Inline Branch Navigation */}
          {siblings && siblings.length > 1 && (
             <div className="flex items-center space-x-2 text-[10px] text-neutral-400 mt-3 pt-2 border-t border-neutral-100 select-none">
               <button 
                 onClick={(e) => { e.stopPropagation(); onSwitchBranch(parentBlockId, siblings[currentSiblingIndex - 1]) }}
                 disabled={currentSiblingIndex === 0}
                 className="p-1 hover:text-neutral-800 disabled:opacity-30 rounded hover:bg-neutral-100"
               >
                 <ChevronLeft size={12} />
               </button>
               <span className="font-medium tracking-wide">{currentSiblingIndex + 1} of {siblings.length}</span>
               <button 
                 onClick={(e) => { e.stopPropagation(); onSwitchBranch(parentBlockId, siblings[currentSiblingIndex + 1]) }}
                 disabled={currentSiblingIndex === siblings.length - 1}
                 className="p-1 hover:text-neutral-800 disabled:opacity-30 rounded hover:bg-neutral-100"
               >
                 <ChevronRight size={12} />
               </button>
             </div>
          )}
        </div>
      )}

      {/* STORY COLUMN (Grid Col 2) */}
      <div 
        className={`${showOutlines ? 'col-start-2' : 'col-start-1'} snap-start relative px-6 md:px-6 py-4 md:py-2 transition-opacity group/story
          ${isFocused || isMobileMenuOpen ? 'opacity-100' : 'opacity-90'}
        `}
      >
          {/* Top-Right Story Generation Menu */}
          <div 
            className={`absolute right-4 bottom-full mb-1 z-30 flex items-center gap-1 bg-white shadow-md border border-neutral-200 rounded-md p-1 transition-opacity ${isStorySelected ? 'opacity-0 pointer-events-none' : 'opacity-0 group-hover/story:opacity-100'}`}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {hasStory && <button onClick={() => onAIRequest(block.id, 'rewrite-story')} className="p-1 text-neutral-400 hover:text-blue-600 rounded" title="Rewrite Story in-place"><Edit2 size={14}/></button>}
            {hasStory && <button onClick={() => onAIRequest(block.id, 'regenerate-story')} className="p-1 text-neutral-400 hover:text-amber-600 rounded" title="Regenerate Story (Creates branch)"><GitBranch size={14}/></button>}
            {!hasStory && (
              <button onClick={() => onAIRequest(block.id, 'fill-missing-stories')} className="flex items-center gap-1 text-xs font-medium text-purple-600 hover:text-purple-800 px-1.5 py-0.5 bg-purple-50 rounded-sm" title="Generate missing stories up to here">
                 <Wand2 size={12} /> Fill To Here
              </button>
            )}
          </div>

          <textarea
            id={`block-${block.id}-story`}
            ref={storyRef}
            value={block.storyText || ''}
            onChange={(e) => onChangeStory(e.target.value)}
            onFocus={() => onFocus('story')}
            onKeyDown={(e) => handleKeyDown(e, 'story')}
            onMouseDown={(e) => {
              if (e.shiftKey && dragState.startIdx !== null && dragState.field === 'story') {
                  e.preventDefault(); setDragState(prev => ({ ...prev, active: true, currentIdx: index })); e.target.blur();
              } else setDragState({ active: false, startIdx: index, currentIdx: index, field: 'story' });
            }}
            onMouseEnter={(e) => {
              if (e.buttons === 1 && dragState.startIdx !== null && dragState.field === 'story') {
                  setDragState(prev => ({ ...prev, active: true, currentIdx: index })); e.target.blur(); 
              }
            }}
            disabled={isGeneratingStory}
            placeholder={isStoryEmptyGlobal && isFirst ? "Write your story..." : ""}
            className={`w-full h-full resize-none overflow-hidden border-none outline-none focus:ring-0 placeholder-neutral-300 leading-relaxed font-serif text-[17px] md:text-lg p-0 m-0 touch-manipulation
              ${isStorySelected ? 'bg-blue-100 rounded text-blue-900 caret-transparent selection:bg-transparent' : 'bg-transparent text-neutral-900'}
            `}
            rows={1}
          />
          
          {isGeneratingStory && (
            <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-30 flex items-center justify-center rounded-md pointer-events-none">
               <Loader2 className="animate-spin text-purple-500" size={24} />
            </div>
          )}
      </div>

    </React.Fragment>
  );
};

// Ghost Row
const GhostRow = ({ lastBlockId, showOutlines, onAIRequest, onAppend }) => {
  const [outlineGenCount, setOutlineGenCount] = useState(3);
  const ghostGenCountRef = useRef(null);

  useEffect(() => {
    const el = ghostGenCountRef.current;
    if (!el) return;
    const handleWheel = (e) => {
      e.preventDefault();
      setOutlineGenCount(c => Math.max(1, Math.min(10, c + (e.deltaY > 0 ? -1 : 1))));
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  return (
    <React.Fragment>
      {showOutlines && (
        <div 
          className="col-start-1 snap-start relative flex flex-col pl-8 md:pl-12 pr-4 md:pr-6 py-4 md:py-2 opacity-40 hover:opacity-100 transition-opacity cursor-text mt-4 group/ghostoutline"
          onClick={onAppend}
        >
          {/* Top-Right Outline Generation Menu for Ghost Row */}
          <div 
            className={`absolute right-4 bottom-full mb-1 z-30 flex items-center gap-1 bg-white shadow-md border border-neutral-200 rounded-md p-1 transition-opacity opacity-0 group-hover/ghostoutline:opacity-100`}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center" title="Generate Outlines (Scroll to change count)" ref={ghostGenCountRef}>
               <Layers size={14} className="text-purple-600 ml-1 mr-1"/>
               <input 
                 type="number" 
                 min="1" max="10" 
                 value={outlineGenCount} 
                 onChange={e => setOutlineGenCount(parseInt(e.target.value)||1)}
                 className="w-8 text-xs text-center border border-neutral-200 rounded-sm focus:ring-1 focus:ring-purple-400 p-0 mr-1 h-5"
               />
               <button onClick={(e) => { e.stopPropagation(); onAIRequest('multiple-outlines', outlineGenCount); }} className="text-xs font-medium text-purple-600 hover:text-purple-800 px-1 bg-purple-50 rounded-sm h-5">Gen Outlines</button>
            </div>
          </div>
          
          <span className="text-neutral-400 italic text-[16px] md:text-sm opacity-0 group-hover/ghostoutline:opacity-100 transition-opacity">Add outline...</span>
        </div>
      )}
      <div 
        className={`${showOutlines ? 'col-start-2' : 'col-start-1'} snap-start relative px-6 md:px-6 py-4 md:py-2 opacity-40 hover:opacity-100 transition-opacity cursor-text mt-4 group/ghoststory`}
        onClick={onAppend}
      >
        <div 
            className={`absolute right-4 bottom-full mb-1 z-30 flex items-center gap-1 bg-white shadow-md border border-neutral-200 rounded-md p-1 transition-opacity opacity-0 group-hover/ghoststory:opacity-100`}
            onMouseDown={(e) => e.stopPropagation()}
        >
            <button onClick={(e) => { e.stopPropagation(); onAIRequest('wand'); }} className="flex items-center gap-1 text-xs font-medium text-purple-600 hover:text-purple-800 px-1.5 py-0.5 bg-purple-50 rounded-sm" title="Generate Next Block">
               <Wand2 size={12} /> Gen Next
            </button>
        </div>
      </div>
    </React.Fragment>
  );
};