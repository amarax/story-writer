import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  GripVertical, Plus, GitBranch, Download, Upload, 
  BookOpen, Type, Trash2, Wand2, Settings, ChevronRight, 
  ChevronLeft, Columns, Layers, Loader2, PanelRightClose, PanelRightOpen,
  Edit2, List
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
  concepts: {},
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
  const [activeTab, setActiveTab] = useState('concepts'); 
  const [focusedBlock, setFocusedBlock] = useState({ id: null, field: null }); 
  const [generatingState, setGeneratingState] = useState({ ids: [], type: null }); 
  const [showOutlines, setShowOutlines] = useState(true);
  const [isPanelOpen, setIsPanelOpen] = useState(true);
  const [selectedConceptId, setSelectedConceptId] = useState(null);
  
  const [dragState, setDragState] = useState({ active: false, startIdx: null, currentIdx: null, field: null });

  const editorContainerRef = useRef(null);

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
        setProjectData(parsed);
      } catch (e) {
        console.error("Failed to parse saved project", e);
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('storyWriterProject', JSON.stringify(projectData));
  }, [projectData]);

  // Adjust panel visibility based on mobile screen size on init
  useEffect(() => {
    if (window.innerWidth < 768) {
      setIsPanelOpen(false);
    }
  }, []);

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

  const handleBranchCreate = (parentBlockId) => {
    setProjectData(prev => {
      const blocks = { ...prev.blocks };
      const parentBlock = blocks[parentBlockId];
      
      const newBranchBlock = createNewBlock('', '');
      
      blocks[newBranchBlock.id] = newBranchBlock;
      blocks[parentBlockId] = {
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
      setTimeout(() => {
        const el = document.getElementById(`concept-${conceptId}`);
        if (el) {
          el.focus();
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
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

  const handleAddConcept = (index = -1) => {
    const newId = generateId();
    const newConcept = { id: newId, name: '', category: '', description: '', aliases: [] };
    
    setProjectData(prev => {
      const conceptEntries = Object.entries(prev.concepts);
      if (index !== -1 && index < conceptEntries.length) {
        conceptEntries.splice(index + 1, 0, [newId, newConcept]);
      } else {
        conceptEntries.push([newId, newConcept]);
      }
      return { ...prev, concepts: Object.fromEntries(conceptEntries) };
    });

    setActiveTab('concepts');
    setSelectedConceptId(newId);
    setTimeout(() => {
      const el = document.getElementById(`concept-${newId}`);
      if (el) {
        el.focus();
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
  };

  const handleUpdateConcept = (updatedConcept) => {
    setProjectData(prev => ({
      ...prev,
      concepts: { ...prev.concepts, [updatedConcept.id]: updatedConcept }
    }));
  };

  const handleDeleteConceptBlock = (conceptId, index) => {
    setProjectData(prev => {
      const conceptEntries = Object.entries(prev.concepts);
      if (conceptEntries.length <= 1) {
         return { ...prev, concepts: { [conceptId]: { id: conceptId, name: '', category: '', description: '', aliases: [] } } };
      }
      
      const newConcepts = { ...prev.concepts };
      delete newConcepts[conceptId];
      return { ...prev, concepts: newConcepts };
    });

    const conceptEntries = Object.entries(projectData.concepts);
    if (conceptEntries.length > 1) {
      const prevIndex = Math.max(0, index - 1);
      const prevId = conceptEntries.filter(([id]) => id !== conceptId)[prevIndex][0];
      setSelectedConceptId(prevId);
      setTimeout(() => {
        const el = document.getElementById(`concept-${prevId}`);
        if (el) {
           el.focus();
           el.setSelectionRange(el.value.length, el.value.length);
        }
      }, 50);
    }
  };

  const handleNavigateConcept = (targetIndex) => {
    const conceptEntries = Object.entries(projectData.concepts);
    if (targetIndex >= 0 && targetIndex < conceptEntries.length) {
      const targetId = conceptEntries[targetIndex][0];
      setSelectedConceptId(targetId);
      setTimeout(() => {
        const el = document.getElementById(`concept-${targetId}`);
        if (el) el.focus();
      }, 10);
    }
  };

  // --- AI Generation & Smart Targeting ---
  const handleAIGeneration = async (blockId, reqMode = 'wand', isGhost = false) => {
    if (generatingState.ids.length > 0) return; 
    
    let newBlocksDict = { ...projectData.blocks };
    const sourceBlock = newBlocksDict[blockId];
    const sourceParent = findParent(blockId, newBlocksDict);
    const currentParentId = sourceParent ? sourceParent.id : null;

    let targetBlockIds = []; 
    let generationType = 'both'; 

    let promptContextPath = [];
    let promptTargetOutline = "";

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

            const prompt = `Based on the following story context, fill in the missing story text for the empty blocks. You must provide exactly ${blocksToFill.length} story paragraphs, corresponding sequentially to each empty block. If an outline is provided, follow it; if not, organically continue the story. Do not invent new outlines, only write the story prose.\n\nContext:\n${contextText}`;

            const schema = {
                type: "OBJECT",
                properties: {
                    storyBeats: { type: "ARRAY", items: { type: "STRING" } },
                    newConcepts: conceptsSchema
                },
                required: ["storyBeats", "newConcepts"]
            };

            const response = await generateAIResponse(prompt, "You are a professional fiction writing assistant.", schema);

            if (response && response.storyBeats) {
                setProjectData(prev => {
                    const blocks = { ...prev.blocks };
                    let finalConcepts = { ...prev.concepts };

                    if (response.newConcepts && response.newConcepts.length > 0) {
                         response.newConcepts.forEach(concept => {
                           const cid = generateId();
                           finalConcepts[cid] = { id: cid, ...concept };
                         });
                    }

                    targetBlockIds.forEach((id, idx) => {
                        if (response.storyBeats[idx]) {
                            blocks[id] = { ...blocks[id], storyText: response.storyBeats[idx] };
                        }
                    });

                    return { ...prev, blocks, concepts: finalConcepts };
                });
            }
            setGeneratingState({ ids: [], type: null });
            
            // Focus last filled story
            setTimeout(() => focusBlock(targetBlockIds[targetBlockIds.length - 1], 'story', 'end'), 100);
            return;
        } else if (reqMode === 'fill-missing-stories') {
            reqMode = 'story-shortcut';
        }
    }

    if (isGhost) {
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
            for(let i=1; i<3; i++) {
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
            for(let i=1; i<3; i++) {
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
    let prompt = "";
    let schema = {};

    if (generationType === 'story') {
        prompt = `Based on the following story context, write the story text for the provided target outline beat. Do not invent a new outline beat, just flesh out the target beat. If you invent any new characters, locations, or important items in this new paragraph, list them in the newConcepts array.\n\nContext:\n${contextText}\n\nTarget Outline Beat:\n${promptTargetOutline}`;
        schema = {
            type: "OBJECT",
            properties: { text: { type: "STRING" }, newConcepts: conceptsSchema },
            required: ["text", "newConcepts"]
        };
    } else if (generationType === 'both') {
         prompt = `Based on the following story context, write the next block. Include a short outlineBeat that summarizes the event, and the actual story text. If you invent any new characters, locations, or important items in this new paragraph, list them in the newConcepts array.\n\nContext:\n${contextText}`;
         schema = {
            type: "OBJECT",
            properties: { outlineBeat: { type: "STRING" }, text: { type: "STRING" }, newConcepts: conceptsSchema },
            required: ["outlineBeat", "text", "newConcepts"]
        };
    } else if (generationType === 'outline') {
         prompt = `Based on the following story context, write the next outline beat. Do not write the story text, only the outline. If you invent any new characters, locations, or important items, list them in the newConcepts array.\n\nContext:\n${contextText}`;
         schema = {
            type: "OBJECT",
            properties: { outlineBeat: { type: "STRING" }, newConcepts: conceptsSchema },
            required: ["outlineBeat", "newConcepts"]
        };
    } else if (generationType === 'multiple-outlines') {
        prompt = `Based on the following story context, generate the next 3 outline beats. Do not write the story text, only the outlines. If you invent any new characters/locations, list them in the newConcepts array.\n\nContext:\n${contextText}`;
        schema = {
            type: "OBJECT",
            properties: { outlineBeats: { type: "ARRAY", items: { type: "STRING" } }, newConcepts: conceptsSchema },
            required: ["outlineBeats", "newConcepts"]
        };
    }
    
    const response = await generateAIResponse(prompt, "You are a professional fiction writing assistant.", schema);
    
    if (response) {
      setProjectData(prev => {
        const blocks = { ...prev.blocks };
        let finalConcepts = { ...prev.concepts };
        
        if (response.newConcepts && response.newConcepts.length > 0) {
            response.newConcepts.forEach(concept => {
              const cid = generateId();
              finalConcepts[cid] = { id: cid, ...concept };
            });
        }

        if (generationType === 'story') {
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
        
        return { ...prev, blocks, concepts: finalConcepts };
      });

      // Target Focus After Generation Completes
      if (generationType === 'outline' || generationType === 'multiple-outlines' || generationType === 'both') {
          setTimeout(() => focusBlock(targetBlockIds[targetBlockIds.length - 1], 'outline', 'end'), 100);
      } else if (generationType === 'story') {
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
  const isStoryEmpty = activePath.length === 1 && !activePath[0].outlineText && !activePath[0].storyText;

  return (
    <div className="fixed inset-0 flex bg-neutral-50 text-neutral-900 font-sans overflow-hidden">
      
      {/* Main Editor Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-white relative h-full">
        
        {/* Header */}
        <header className="h-14 border-b border-neutral-200 flex items-center justify-between px-4 md:px-6 bg-white shrink-0 z-20 relative">
          <input 
            type="text" 
            className="text-[16px] md:text-lg font-semibold bg-transparent border-none outline-none focus:ring-0 truncate w-1/3"
            value={projectData.title}
            onChange={(e) => setProjectData({...projectData, title: e.target.value})}
            placeholder="Story Title"
          />
          <div className="flex items-center space-x-1 md:space-x-2 text-neutral-500">
            <button onClick={() => setShowOutlines(!showOutlines)} className="p-1.5 md:p-2 hover:bg-neutral-100 rounded-md transition-colors flex items-center space-x-2" title={showOutlines ? "Hide Outlines" : "Show Outlines"}>
              {showOutlines ? <Columns size={18} className="text-blue-600" /> : <Columns size={18} />}
              <span className="text-sm font-medium hidden md:inline">{showOutlines ? 'Dual Pane' : 'Story Only'}</span>
            </button>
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

        {/* Unified 2D Scroll Container - Resolves "Scrolling inside scrolling" */}
        <div className="flex-1 relative overflow-auto snap-x snap-mandatory scrollbar-none" ref={editorContainerRef} style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
          {/* On Mobile: Explodes width to 185vw to allow native horizontal scroll without nesting */}
          <div className={`mx-auto min-h-full pb-64 pt-8 md:pt-12 px-0 md:px-12 lg:px-24 transition-all duration-300 ${showOutlines ? 'w-[185vw] md:w-full max-w-5xl' : 'w-full max-w-5xl'}`}>
            
            <style>{`.scrollbar-none::-webkit-scrollbar { display: none; }`}</style>
            <div className={`grid w-full ${showOutlines ? 'grid-cols-[85vw_100vw] md:grid-cols-[minmax(250px,1fr)_2fr]' : 'grid-cols-[100vw] md:grid-cols-1'}`}>
                
                {/* Vertical Line on Desktop */}
                {showOutlines && (
                   <div className="col-start-1 row-start-1 row-span-full border-r border-neutral-200 hidden md:block mt-2 h-full z-0 pointer-events-none"></div>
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
                      isStoryEmpty={isStoryEmpty}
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
                      onBranch={() => handleBranchCreate(block.id)}
                      onSwitchBranch={switchBranch}
                      onAIRequest={(mode) => handleAIGeneration(block.id, mode)}
                      onConceptClick={handleConceptClick}
                    />
                  );
                })}

                {/* Ghost Block */}
                {!isLastBlockEmpty && lastBlock && generatingState.ids.length === 0 && (
                  <GhostRow 
                     lastBlockId={lastBlock.id} 
                     showOutlines={showOutlines} 
                     onAIRequest={(mode) => handleAIGeneration(lastBlock.id, mode, true)}
                     onAppend={() => appendNewBlock(lastBlock.id, 'story')}
                  />
                )}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: Sidebar Panels */}
      {isPanelOpen && (
        <div className="w-80 bg-neutral-50 border-l border-neutral-200 flex flex-col shrink-0 absolute md:relative right-0 top-14 md:top-0 bottom-0 z-30 shadow-xl md:shadow-none transition-transform">
          
          <div className="flex border-b border-neutral-200 bg-neutral-100">
            <TabButton active={activeTab === 'concepts'} onClick={() => setActiveTab('concepts')} icon={<BookOpen size={16}/>} label="Concepts" />
            <TabButton active={activeTab === 'guides'} onClick={() => setActiveTab('guides')} icon={<Settings size={16}/>} label="Guides" />
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {activeTab === 'concepts' && (
              <div className="space-y-4 pb-8" onClick={(e) => {
                 if (e.target === e.currentTarget && Object.keys(projectData.concepts).length === 0) handleAddConcept();
              }}>
                <p className="text-xs text-neutral-400 italic mb-2 select-none">
                  <strong>Tip:</strong> Write concepts naturally. Use <code>Name: Description</code>. Auto-tag with <code>#tag</code> and aliases with <code>@alias</code>.
                </p>
                
                {Object.keys(projectData.concepts).length === 0 && (
                  <p className="text-sm text-neutral-500 italic mt-4 cursor-text" onClick={() => handleAddConcept()}>
                    Start typing here or use the AI to generate concepts automatically!
                  </p>
                )}

                {Object.values(projectData.concepts).map((concept, index) => (
                  <ConceptBlock 
                    key={concept.id}
                    concept={concept}
                    index={index}
                    isSelected={selectedConceptId === concept.id}
                    onClick={() => setSelectedConceptId(concept.id)}
                    onUpdate={handleUpdateConcept}
                    onDelete={handleDeleteConceptBlock}
                    onEnter={handleAddConcept}
                    onNavigate={handleNavigateConcept}
                  />
                ))}
              </div>
            )}

            {activeTab === 'guides' && (
              <div className="space-y-6">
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
        </div>
      )}
    </div>
  );
}

// --- Sub-Components ---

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
          className="font-normal text-blue-600 hover:text-blue-800 underline decoration-blue-300 underline-offset-2 cursor-pointer transition-colors pointer-events-auto"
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

// Formatting & Parsing logic for the Seamless Concept Block
const formatConceptText = (concept) => {
  if (!concept.name && !concept.description && !concept.category && (!concept.aliases || concept.aliases.length === 0)) return '';
  let text = '';
  if (concept.name) text += `${concept.name}: `;
  if (concept.description) text += concept.description;
  if (concept.category) text += ` #${concept.category.replace(/\s+/g, '_')}`;
  if (concept.aliases && concept.aliases.length > 0) {
    text += ` ${concept.aliases.map(a => '@' + a.replace(/\s+/g, '_')).join(' ')}`;
  }
  return text.trim();
};

const parseConceptText = (text, existingId) => {
  let category = '';
  let aliases = [];
  let description = text;

  const categoryMatch = description.match(/#([\w-]+)/);
  if (categoryMatch) {
    category = categoryMatch[1].replace(/_/g, ' ');
    description = description.replace(categoryMatch[0], '');
  }

  const aliasMatches = description.match(/@([\w-]+)/g);
  if (aliasMatches) {
    aliases = aliasMatches.map(a => a.substring(1).replace(/_/g, ' '));
    aliasMatches.forEach(match => {
      description = description.replace(match, '');
    });
  }

  let name = '';
  const colonIndex = description.indexOf(':');
  if (colonIndex !== -1) {
    name = description.substring(0, colonIndex).trim();
    description = description.substring(colonIndex + 1).trim();
  } else {
    const words = description.trim().split(/\s+/);
    name = words.slice(0, 3).join(' '); 
    description = description.trim(); 
  }

  return { id: existingId, name: name.trim(), category: category.trim(), aliases, description: description.trim() };
};

const ConceptBlock = ({ concept, isSelected, onClick, onUpdate, onDelete, onEnter, onBackspace, index, onNavigate }) => {
  const textareaRef = useRef(null);
  const [localText, setLocalText] = useState(formatConceptText(concept));

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = '0px';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [localText]);

  useEffect(() => {
    if (document.activeElement !== textareaRef.current) {
       setLocalText(formatConceptText(concept));
    }
  }, [concept]);

  const handleChange = (e) => {
    setLocalText(e.target.value);
    onUpdate(parseConceptText(e.target.value, concept.id));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onEnter(index);
    } else if (e.key === 'Backspace' && localText === '') {
      e.preventDefault();
      onDelete(concept.id, index);
    } else if (e.key === 'ArrowUp' && e.target.selectionStart === 0) {
      e.preventDefault();
      onNavigate(index - 1);
    } else if (e.key === 'ArrowDown' && e.target.selectionEnd === localText.length) {
      e.preventDefault();
      onNavigate(index + 1);
    }
  };

  return (
    <textarea
      id={`concept-${concept.id}`}
      ref={textareaRef}
      value={localText}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onClick={onClick}
      placeholder="Name: Description #category @alias"
      className={`w-full resize-none overflow-hidden border-none outline-none focus:ring-0 leading-relaxed font-serif text-[16px] md:text-[15px] p-0 m-0 bg-transparent transition-colors duration-200 touch-manipulation ${isSelected ? 'text-neutral-900' : 'text-neutral-500 hover:text-neutral-800'}`}
      rows={1}
    />
  );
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
  isPanelOpen, isStoryEmpty, focusedField, generatingState, dragState, setDragState, 
  onFocus, onTab, onNavigate, onChangeOutline, onChangeStory, 
  onSplit, onMerge, onBranch, onSwitchBranch, onAIRequest, onConceptClick
}) => {
  const outlineRef = useRef(null);
  const storyRef = useRef(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const isGeneratingThis = generatingState.ids.includes(block.id);
  const genType = generatingState.type;
  
  const isGeneratingOutline = isGeneratingThis && (genType === 'both' || genType === 'multiple-outlines' || genType === 'outline');
  const isGeneratingStory = isGeneratingThis && (genType === 'both' || genType === 'story');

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
    
    // Fire immediately and register window resize
    handleResizeHeights();
    window.addEventListener('resize', handleResizeHeights);
    return () => window.removeEventListener('resize', handleResizeHeights);
    
    // Dependencies trigger recalculation if the layout/contents change
  }, [block.outlineText, block.storyText, showOutlines, isPanelOpen]);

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
        onAIRequest(isEmpty ? 'multiple-outlines' : 'outline-shortcut');
      } else {
        onAIRequest('fill-missing-stories');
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
          className={`col-start-1 ${isFirst ? 'snap-start' : ''} relative flex flex-col pl-8 md:pl-12 pr-4 md:pr-6 py-4 md:py-2 transition-opacity group/block
            ${isFocused || isMobileMenuOpen ? 'opacity-100' : 'opacity-80 md:opacity-70'}
          `}
        >
          {/* Gutter Hitbox & Menu - Extremely isolated to prevent unintended text-hover activation */}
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
                <button onClick={(e) => { e.stopPropagation(); onBranch(); setIsMobileMenuOpen(false); }} className="p-1.5 md:p-1 text-neutral-400 hover:text-amber-600 rounded transition-colors" title="Branch directly from here">
                  <GitBranch size={16} />
                </button>
                <button onClick={(e) => { e.stopPropagation(); onAIRequest('wand'); setIsMobileMenuOpen(false); }} className="p-1.5 md:p-1 text-neutral-400 hover:text-purple-600 rounded transition-colors" title="Generate Text (Ctrl+Enter)">
                  <Wand2 size={16} />
                </button>
                <button onClick={(e) => { e.stopPropagation(); onAIRequest('multiple-outlines'); setIsMobileMenuOpen(false); }} className="p-1.5 md:p-1 text-neutral-400 hover:text-purple-600 rounded transition-colors" title="Generate Next 3 Outlines">
                  <Layers size={16} />
                </button>
             </div>
          </div>

          {/* Outline Content */}
          <div className="relative w-full flex-1">
             
             {/* Visual Layer - Contains Concepts. Completely ignores normal pointer events so Textarea receives focus */}
             <div className={`absolute top-0 left-0 w-full h-full z-20 pointer-events-none whitespace-pre-wrap break-words font-sans text-[16px] md:text-sm leading-relaxed p-0 m-0 ${isOutlineSelected ? 'text-blue-900/50' : ''}`}>
               {block.outlineText ? renderHighlightedText(block.outlineText, concepts, onConceptClick) : <span className={`text-neutral-300 italic transition-opacity ${focusedField === 'outline' ? 'opacity-50' : 'opacity-0 group-hover/block:opacity-100'}`}>Add outline...</span>}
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
               <span className="font-medium tracking-wide">Branch {currentSiblingIndex + 1} of {siblings.length}</span>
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
        className={`${showOutlines ? 'col-start-2' : 'col-start-1'} ${isFirst ? 'snap-start' : ''} relative px-6 md:px-6 py-4 md:py-2 transition-opacity
          ${isFocused || isMobileMenuOpen ? 'opacity-100' : 'opacity-90'}
        `}
      >
          {/* Uses explicit 17px minimum on mobile to naturally prevent iOS double tap zoom without blocking swipe panning */}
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
            placeholder={isStoryEmpty ? "Write your story..." : ""}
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
  const [isHovered, setIsHovered] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <React.Fragment>
      {showOutlines && (
        <div 
          className="col-start-1 relative flex flex-col pl-8 md:pl-12 pr-4 md:pr-6 py-4 md:py-2 opacity-40 hover:opacity-100 transition-opacity cursor-text mt-4 group/ghost"
          onClick={onAppend}
        >
          <div 
            className="absolute left-0 top-0 bottom-0 w-8 md:w-12 z-20 cursor-pointer md:cursor-default"
            onClick={(e) => { e.stopPropagation(); setIsMobileMenuOpen(!isMobileMenuOpen); }}
            onMouseEnter={() => setIsHovered(true)} 
            onMouseLeave={() => { setIsHovered(false); setIsMobileMenuOpen(false); }}
          >
            <div className={`absolute left-1 md:left-0 top-3 md:top-2 flex flex-col md:flex-row items-center gap-1 md:space-x-1 bg-white shadow-sm border border-neutral-100 rounded-md p-1 transition-opacity
               ${isHovered || isMobileMenuOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}
            `}>
              <button onClick={(e) => { e.stopPropagation(); onAIRequest('wand'); }} className="p-1.5 md:p-1 text-neutral-400 hover:text-purple-600 rounded transition-colors" title="Generate Next Block">
                <Wand2 size={16} />
              </button>
              <button onClick={(e) => { e.stopPropagation(); onAIRequest('multiple-outlines'); }} className="p-1.5 md:p-1 text-neutral-400 hover:text-purple-600 rounded transition-colors" title="Generate Next 3 Outlines">
                <Layers size={16} />
              </button>
            </div>
          </div>
          <span className="text-neutral-400 italic text-[16px] md:text-sm opacity-0 group-hover/ghost:opacity-100 transition-opacity">Add outline...</span>
        </div>
      )}
      <div 
        className={`${showOutlines ? 'col-start-2' : 'col-start-1'} relative px-6 md:px-6 py-4 md:py-2 opacity-40 hover:opacity-100 transition-opacity cursor-text mt-4`}
        onClick={onAppend}
      >
      </div>
    </React.Fragment>
  );
};