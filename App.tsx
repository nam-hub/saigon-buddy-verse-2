
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  MessageCircle, User, Send, Activity, AlertTriangle, 
  Sun, Moon, PlusCircle, Trash2, CheckSquare, Square,
  Plus, Calendar as CalIcon, Heart, Wind, CheckCircle2, 
  Layout, Book, Edit3, X, ChevronRight, Check, Gamepad2, 
  Droplet, Moon as MoonIcon, Smile, Award, History, Circle, Flame, Coffee
} from 'lucide-react';
import { Message, UserProfile, MoodEntry, MoodMode, DiaryEntry, Task, HealthEntry, GratitudeEntry, BingoState } from './types';
import { DEFAULT_PROFILE } from './constants';
import { getBuddyResponse } from './geminiService';
import { Line } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler } from 'chart.js';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler);

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'buddy' | 'health' | 'profile'>('buddy');
  const [profile, setProfile] = useState<UserProfile>(() => {
    const saved = localStorage.getItem('sg_buddy_profile');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return { ...DEFAULT_PROFILE, ...parsed };
      } catch (e) {
        console.error("Failed to parse profile", e);
        return DEFAULT_PROFILE;
      }
    }
    return DEFAULT_PROFILE;
  });
  
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isSilentMode, setIsSilentMode] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  
  const [moodHistory, setMoodHistory] = useState<MoodEntry[]>(() => {
    const saved = localStorage.getItem('sg_buddy_moods');
    return saved ? JSON.parse(saved) : Array(7).fill({ date: '-', value: 0, emoji: '?', hasData: false });
  });

  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>(() => {
    const saved = localStorage.getItem('sg_buddy_diary');
    return saved ? JSON.parse(saved) : [];
  });
  
  const [tasks, setTasks] = useState<Task[]>(() => {
    const saved = localStorage.getItem('sg_buddy_tasks');
    return saved ? JSON.parse(saved) : [];
  });
  
  // Health Check-in State
  const [healthForm, setHealthForm] = useState<Omit<HealthEntry, 'date'>>({
    sleep: 8,
    water: 8,
    moodLevel: 3,
    moodEmoji: '🙂'
  });
  const [isCheckinSuccess, setIsCheckinSuccess] = useState(false);

  // New States for requested features
  const [showAllDiary, setShowAllDiary] = useState(false);
  const [gratitudeInputs, setGratitudeInputs] = useState(['', '', '']);
  const [isGratitudeSubmitting, setIsGratitudeSubmitting] = useState(false);

  const [bingo, setBingo] = useState<BingoState>({
    board: Array(9).fill(null),
    buddyBoard: Array(9).fill(null),
    userChecked: [],
    buddyChecked: [],
    winner: null
  });

  const [lastReminderTime, setLastReminderTime] = useState<number>(Date.now());
  const [showReminderModal, setShowReminderModal] = useState(false);

  const [taskModal, setTaskModal] = useState(false);
  const [viewingTask, setViewingTask] = useState<Task | null>(null);
  const [newTask, setNewTask] = useState({ title: '', description: '' });
  const [game, setGame] = useState(new Chess());
  const [gameType, setGameType] = useState<'none' | 'chess' | 'breathing' | 'bingo'>('none');
  const [breathingPhase, setBreathingPhase] = useState<'idle' | 'inhale' | 'hold' | 'exhale'>('idle');
  const [breathingText, setBreathingText] = useState('Sẵn sàng chưa?');
  const [showEmergency, setShowEmergency] = useState(false);
  const [viewingDiary, setViewingDiary] = useState<DiaryEntry | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    localStorage.setItem('sg_buddy_profile', JSON.stringify(profile));
    localStorage.setItem('sg_buddy_moods', JSON.stringify(moodHistory));
    localStorage.setItem('sg_buddy_diary', JSON.stringify(diaryEntries));
    localStorage.setItem('sg_buddy_tasks', JSON.stringify(tasks));
  }, [profile, moodHistory, diaryEntries, tasks]);

  useEffect(() => {
    if (messages.length === 0) {
      setMessages([{
        id: '1', role: 'model', timestamp: new Date(),
        text: "Hãy cùng bắt đầu trò chuyện cùng nhau nhé!"
      }]);
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      if (now - lastReminderTime > 60 * 60 * 1000) {
        setShowReminderModal(true);
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [lastReminderTime]);

  useEffect(() => {
    const today = new Date().toLocaleDateString('vi-VN');
    if (profile.lastMoodUpdate && profile.lastMoodUpdate !== today) {
      // Check if they missed a day to reset streak
      try {
        const lastDateParts = profile.lastMoodUpdate.split('/');
        const lastDate = new Date(Number(lastDateParts[2]), Number(lastDateParts[1]) - 1, Number(lastDateParts[0]));
        const currDate = new Date();
        currDate.setHours(0, 0, 0, 0);
        lastDate.setHours(0, 0, 0, 0);
        
        const diffDays = Math.round((currDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
        
        if (diffDays > 1) {
          setProfile(prev => ({ ...prev, moodStreak: 0 }));
        }
      } catch (e) {
        console.error("Error checking streak reset", e);
      }
    }
  }, [profile.lastMoodUpdate]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isTyping]);

  const handleSendMessage = async (customText?: string) => {
    const textToSend = customText || inputText;
    if (!textToSend.trim()) return;

    const userMessage: Message = { id: Date.now().toString(), role: 'user', text: textToSend, timestamp: new Date() };
    setMessages(prev => [...prev, userMessage]);
    if (!customText) setInputText('');
    setIsTyping(true);

    // Silent Companion Logic
    const silentTriggers = ["im lặng ngồi với tao", "im lặng đi", "đừng nói gì hết", "ngồi im với tao"];
    const isRequestingSilence = silentTriggers.some(t => textToSend.toLowerCase().includes(t));

    if (isSilentMode && !isRequestingSilence) {
      setIsSilentMode(false);
      // Buddy will ask "Mày ổn hơn chút chưa?" via Gemini or we can force it
    }

    if (isRequestingSilence) {
      setIsSilentMode(true);
    }

    const response = await getBuddyResponse([...messages, userMessage], profile);
    let cleanText = response;
    
    if (isSilentMode && !isRequestingSilence) {
       // If we just broke silence, Gemini should handle it based on instructions
    }

    const jsonMatch = response.match(/```json\s*([\s\S]*?)\s*```/);
    if (jsonMatch) {
      try {
        const data = JSON.parse(jsonMatch[1]);
        if (data.profile_update) setProfile(prev => ({ ...prev, ...data.profile_update }));
        if (data.is_emergency) setShowEmergency(true);
        if (data.mood_entry) {
          setMoodHistory(prev => {
            const now = new Date();
            const dateStr = `${now.getDate()}/${now.getMonth() + 1}`;
            const updated = [...prev];
            updated.shift();
            updated.push({ ...data.mood_entry, date: dateStr, hasData: true });
            return updated;
          });
        }
        if (data.diary_entry) {
          const entry: DiaryEntry = {
            id: Date.now().toString(),
            date: new Date().toLocaleDateString('vi-VN'),
            content: data.diary_entry.content
          };
          setDiaryEntries(prev => [entry, ...prev]);
        }
        cleanText = response.replace(/```json\s*([\s\S]*?)\s*```/, '').trim();
      } catch (e) { console.error("JSON parse error", e); }
    }

    setMessages(prev => [...prev, { id: Date.now().toString(), role: 'model', text: cleanText, timestamp: new Date() }]);
    setIsTyping(false);
  };

  const handleHealthCheckin = () => {
    const now = new Date();
    const dateStr = now.toLocaleDateString('vi-VN');
    const entry: HealthEntry = { ...healthForm, date: dateStr };
    
    const newHistory = [...profile.healthHistory];
    if (newHistory.length >= 30) newHistory.shift();
    newHistory.push(entry);

    // Mood reduction logic: sleep < 6h or water < 5 ly
    let moodReduction = 0;
    if (entry.sleep < 6) moodReduction += 15;
    if (entry.water < 5) moodReduction += 10;

    const moodImpact = (entry.sleep / 8) * 40 + (entry.water / 8) * 20 + (entry.moodLevel / 5) * 40;
    const newMoodPercent = Math.max(0, Math.min(100, Math.round(moodImpact - moodReduction)));

    const today = new Date().toLocaleDateString('vi-VN');

    setProfile(prev => ({ 
      ...prev, 
      healthHistory: newHistory,
      mood: `Đang cảm thấy ${entry.moodEmoji} (${newMoodPercent}%)`,
      lastUpdate: today
    }));

    setMoodHistory(prev => {
      const updated = [...prev];
      updated.shift();
      updated.push({ date: `${now.getDate()}/${now.getMonth() + 1}`, value: newMoodPercent, emoji: entry.moodEmoji, hasData: true });
      return updated;
    });

    setIsCheckinSuccess(true);
    setTimeout(() => setIsCheckinSuccess(false), 3000);

    handleSendMessage(`Tao vừa check-in sức khỏe hôm nay nè Buddy: \n- Ngủ: ${entry.sleep}h\n- Nước: ${entry.water} ly\n- Tâm trạng: ${entry.moodEmoji} (Mức ${entry.moodLevel}/5). Mày thấy sao?`);
  };

  const submitGratitudeJournal = () => {
    const items = gratitudeInputs.filter(i => i.trim() !== '');
    if (items.length === 0) return;

    const entry: GratitudeEntry = {
      id: Date.now().toString(),
      date: new Date().toLocaleDateString('vi-VN'),
      items
    };

    setIsGratitudeSubmitting(true);
    setProfile(prev => ({
      ...prev,
      gratitudeHistory: [entry, ...prev.gratitudeHistory]
    }));

    handleSendMessage(`Buddy ơi, hôm nay tao thấy biết ơn mấy chuyện này nè: \n${items.map((it, idx) => `${idx + 1}. ${it}`).join('\n')}\nCảm thấy nhẹ lòng hẳn luôn!`);
    
    setTimeout(() => {
      setGratitudeInputs(['', '', '']);
      setIsGratitudeSubmitting(false);
    }, 2000);
  };

  const handleAddTask = () => {
    if (!newTask.title.trim()) return;
    const task: Task = {
      id: Date.now().toString(),
      title: newTask.title,
      description: newTask.description,
      completed: false,
      createdAt: new Date().toLocaleDateString('vi-VN')
    };
    setTasks(prev => [task, ...prev]);
    setNewTask({ title: '', description: '' });
    setTaskModal(false);
  };

  const toggleTask = (id: string) => {
    setTasks(prev => prev.map(t => t.id === id ? { ...t, completed: !t.completed } : t));
  };

  const deleteTask = (id: string) => {
    setTasks(prev => prev.filter(t => t.id !== id));
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    setShowScrollBottom(scrollHeight - scrollTop - clientHeight > 100);
  };

  const scrollToBottom = () => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  };

  const startBreathing = () => {
    setBreathingPhase('inhale');
    setBreathingText('Hít vào thật sâu (4s)...');
    const inhaleTimer = setTimeout(() => {
      setBreathingPhase('hold');
      setBreathingText('Nín thở nào (7s)...');
      const holdTimer = setTimeout(() => {
        setBreathingPhase('exhale');
        setBreathingText('Thở ra từ từ (8s)...');
        const exhaleTimer = setTimeout(() => {
          startBreathing(); // Loop continuously
        }, 8000);
      }, 7000);
    }, 4000);
  };

  const handleBingoMove = (idx: number) => {
    if (bingo.winner || bingo.userChecked.includes(idx) || bingo.buddyChecked.includes(idx)) return;
    
    const newUserChecked = [...bingo.userChecked, idx];
    
    const checkWin = (checked: number[]) => {
      const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
      return lines.some(line => line.every(i => checked.includes(i)));
    };

    if (checkWin(newUserChecked)) {
      setBingo(prev => ({ ...prev, userChecked: newUserChecked, winner: 'user' }));
      return;
    }

    if (newUserChecked.length + bingo.buddyChecked.length === 9) {
      setBingo(prev => ({ ...prev, userChecked: newUserChecked, winner: 'draw' }));
      return;
    }

    setBingo(prev => ({ ...prev, userChecked: newUserChecked }));

    // Buddy moves after 600ms
    setTimeout(() => {
      setBingo(prev => {
        if (prev.winner) return prev;
        const available = [0,1,2,3,4,5,6,7,8].filter(i => !prev.userChecked.includes(i) && !prev.buddyChecked.includes(i));
        if (available.length === 0) return prev;
        
        const buddyMove = available[Math.floor(Math.random() * available.length)];
        const newBuddyChecked = [...prev.buddyChecked, buddyMove];
        const buddyWin = checkWin(newBuddyChecked);
        
        return {
          ...prev,
          buddyChecked: newBuddyChecked,
          winner: buddyWin ? 'buddy' : (prev.userChecked.length + newBuddyChecked.length === 9 ? 'draw' : null)
        };
      });
    }, 600);
  };

  const resetBingo = () => {
    setBingo({
      board: Array(9).fill(null),
      buddyBoard: Array(9).fill(null),
      userChecked: [],
      buddyChecked: [],
      winner: null
    });
  };

  const onDrop = (sourceSquare: string, targetSquare: string) => {
    try {
      const move = game.move({ from: sourceSquare, to: targetSquare, promotion: 'q' });
      if (move === null) return false;
      setGame(new Chess(game.fen()));
      setTimeout(() => {
        const moves = game.moves();
        if (moves.length > 0) {
          const randomMove = moves[Math.floor(Math.random() * moves.length)];
          game.move(randomMove);
          setGame(new Chess(game.fen()));
        }
      }, 500);
      return true;
    } catch { return false; }
  };

  const ListEditor = ({ items, label, onUpdate, isEmptyState }: { items: string[], label: string, onUpdate: (newItems: string[]) => void, isEmptyState?: boolean }) => {
    const [inputValue, setInputValue] = useState('');
    const addItem = () => { if (inputValue.trim()) { onUpdate([...items, inputValue.trim()]); setInputValue(''); } };
    return (
      <div className="bg-white/5 p-4 rounded-3xl border border-white/5 space-y-3 transition-all duration-300">
        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">{label}</p>
        <div className="flex flex-wrap gap-2">
          {isEmptyState || items.length === 0 ? (
            <span className="text-xs text-gray-500 italic py-1">Không có dữ liệu</span>
          ) : (
            items.map((it, idx) => (
              <span key={idx} className="bg-white/5 px-3 py-1 rounded-full text-xs flex items-center gap-2 border border-white/5 transition-all duration-300">
                {it}
                <button onClick={() => onUpdate(items.filter((_, i) => i !== idx))} className="text-red-400 hover:text-red-500 transition-colors"><X size={12} /></button>
              </span>
            ))
          )}
        </div>
        <div className="flex gap-2">
          <input value={inputValue} onChange={e => setInputValue(e.target.value)} onKeyDown={e => e.key === 'Enter' && addItem()} placeholder={`Thêm...`} className="flex-1 bg-white/5 border border-white/5 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#A8E6CF]/50 transition-all duration-300" />
          <button onClick={addItem} className="bg-[#A8E6CF]/20 text-[#A8E6CF] p-2 rounded-xl hover:bg-[#A8E6CF]/30 transition-all duration-300"><Plus size={16} /></button>
        </div>
      </div>
    );
  };

  return (
    <div className={`flex flex-col h-screen transition-all duration-300 overflow-hidden bg-[#1A1A2E] text-[#e0e0e0]`}>
      <header className="px-5 py-4 flex justify-between items-center bg-[#1A1A2E]/80 backdrop-blur-xl border-b border-white/10 z-50 transition-all duration-300">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-[#A8E6CF] via-[#D7BDE2] to-[#FFCCBC] rounded-2xl flex items-center justify-center shadow-lg shadow-purple-500/20 rotate-3">
            <span className="text-xl font-black italic text-[#1A1A2E]">SB</span>
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#A8E6CF] tracking-tight leading-none">Sài Gòn Buddy</h1>
            <p className="text-[10px] text-gray-400 uppercase tracking-widest mt-0.5">Health & Chat Vibe</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
           <button onClick={() => {
             setShowEmergency(true);
             const userMsg = profile.mode === 'Polite' ? "Bây giờ tâm trạng của tôi thật sự không tốt, bạn có thể ở lại với tôi không?" : 
                            profile.mode === 'Friendly' ? "Bây giờ tâm trạng của tớ thật sự không tốt, cậu có thể ở lại với tớ không?" :
                            "bây giờ tâm trạng của tao thật sự không tốt, mày có thể ở lại với tao không";
             handleSendMessage(userMsg);
           }} className="p-2.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/50 transition-all duration-300 group">
             <AlertTriangle size={18} className="text-red-500 group-hover:scale-110 transition-transform" />
           </button>
           <div className="flex items-center gap-2 bg-white/5 px-3 py-1.5 rounded-full border border-white/10 cursor-pointer transition-all duration-300" onClick={() => setActiveTab('profile')}>
              <span className="w-2 h-2 rounded-full bg-[#A8E6CF] animate-pulse"></span>
              <span className="text-xs font-medium text-[#A8E6CF] truncate max-w-[80px]">{profile.buddyName}</span>
           </div>
        </div>
      </header>

      <main className="flex-1 relative overflow-hidden bg-center bg-no-repeat bg-cover transition-all duration-300" style={{ backgroundImage: activeTab === 'buddy' ? 'url("https://images.unsplash.com/photo-1549416518-e2152060166f?auto=format&fit=crop&q=80&w=1600")' : 'none', backgroundBlendMode: 'overlay', backgroundColor: 'rgba(26,26,46,0.9)' }}>
        <AnimatePresence mode="wait">
          {activeTab === 'buddy' && (
            <motion.div key="chat" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col h-full relative">
              <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto p-4 space-y-6 scroll-smooth pb-32">
                {messages.map(msg => (
                  <motion.div key={msg.id} initial={{ x: msg.role === 'user' ? 20 : -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] p-4 rounded-3xl shadow-xl transition-all duration-300 ${
                      msg.role === 'user' 
                        ? 'bg-[#A8E6CF]/20 text-[#A8E6CF] rounded-tr-none border border-[#A8E6CF]/30' 
                        : 'bg-[#D7BDE2]/20 text-[#D7BDE2] rounded-tl-none border border-[#D7BDE2]/30'
                    }`}>
                      <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                      <div className="flex justify-between items-center mt-2 opacity-60 text-[9px]">
                        <span>{msg.role === 'user' ? profile.name : profile.buddyName}</span>
                        <span>{msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                    </div>
                  </motion.div>
                ))}
                {isTyping && <div className="flex justify-start"><div className="bg-[#D7BDE2]/20 text-[#D7BDE2] rounded-2xl px-4 py-3 animate-pulse border border-[#D7BDE2]/30 transition-all duration-300">Buddy đang nhắn...</div></div>}
              </div>

              <AnimatePresence>
                {showScrollBottom && (
                  <motion.button 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    onClick={scrollToBottom}
                    className="absolute bottom-24 right-6 p-3 bg-[#D7BDE2] text-[#1A1A2E] rounded-full shadow-2xl z-40 hover:scale-110 active:scale-95 transition-all"
                  >
                    <Plus className="rotate-45" size={24} />
                  </motion.button>
                )}
              </AnimatePresence>

              <div className="absolute bottom-4 left-4 right-4 max-w-2xl mx-auto flex gap-2">
                <input value={inputText} onChange={e => setInputText(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSendMessage()} placeholder="Trò chuyện cùng Buddy nhé..." className="flex-1 bg-[#1A1A2E]/60 backdrop-blur-xl border border-white/10 rounded-2xl px-5 py-4 focus:outline-none focus:border-[#A8E6CF]/50 shadow-2xl transition-all duration-300" />
                <button onClick={() => handleSendMessage()} className="bg-gradient-to-r from-[#A8E6CF] to-[#D7BDE2] p-4 rounded-2xl text-[#1A1A2E] shadow-lg hover:scale-105 active:scale-95 transition-all"><Send size={22} /></button>
              </div>
            </motion.div>
          )}

          {activeTab === 'health' && (
            <motion.div key="health" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="h-full overflow-y-auto p-6 pb-24 space-y-8">
               <div className="flex justify-between items-center">
                  <h2 className="text-2xl font-black text-[#A8E6CF] flex items-center gap-2"><Heart size={28} /> Sức Khỏe & Chill</h2>
               </div>

               <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                   {/* Daily Form */}
                  <motion.div initial={{ x: -20 }} animate={{ x: 0 }} className="bg-[#1A1A2E]/60 border border-white/10 rounded-[40px] p-6 shadow-2xl relative overflow-hidden transition-all duration-300">
                     <div className="absolute top-0 right-0 w-32 h-32 bg-[#A8E6CF]/5 blur-3xl -z-10"></div>
                     <h3 className="font-bold mb-6 flex items-center gap-2 text-[#A8E6CF]"><Edit3 size={18} /> Check-in sức khỏe nhé!</h3>
                     
                     <div className="space-y-6">
                        <div>
                           <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-2 block flex items-center gap-2">
                              <MoonIcon size={12} className="text-[#D7BDE2]" /> Ngủ được mấy tiếng?
                           </label>
                           <div className="flex items-center gap-4">
                              <input type="range" min="0" max="15" value={healthForm.sleep} onChange={e => setHealthForm({...healthForm, sleep: Number(e.target.value)})} className="flex-1 accent-[#D7BDE2] h-1 bg-white/10 rounded-lg appearance-none cursor-pointer" />
                              <span className="text-lg font-black w-10 text-center text-[#D7BDE2]">{healthForm.sleep}h</span>
                           </div>
                        </div>

                        <div>
                           <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-2 block flex items-center gap-2">
                              <Droplet size={12} className="text-blue-400" /> Uống được mấy ly nước?
                           </label>
                           <div className="flex items-center gap-4">
                              <input type="range" min="0" max="20" value={healthForm.water} onChange={e => setHealthForm({...healthForm, water: Number(e.target.value)})} className="flex-1 accent-blue-400 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer" />
                              <span className="text-lg font-black w-10 text-center text-blue-400">{healthForm.water}</span>
                           </div>
                        </div>

                        <div>
                           <label className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-4 block flex items-center gap-2">
                              <Smile size={12} className="text-[#FFCCBC]" /> Mood hôm nay sao?
                           </label>
                           <div className="flex justify-between items-center gap-2">
                              {['😢', '😕', '🙂', '😊', '🤩'].map((emoji, idx) => (
                                 <button key={idx} onClick={() => setHealthForm({...healthForm, moodEmoji: emoji, moodLevel: idx + 1})} className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl transition-all ${healthForm.moodEmoji === emoji ? 'bg-[#FFCCBC]/20 border-2 border-[#FFCCBC] scale-110 shadow-lg' : 'bg-white/5 grayscale border border-white/5 hover:grayscale-0'}`}>
                                    {emoji}
                                 </button>
                              ))}
                           </div>
                        </div>

                        <button onClick={handleHealthCheckin} disabled={isCheckinSuccess} className={`w-full py-4 rounded-2xl font-black text-[#1A1A2E] shadow-xl transition-all flex items-center justify-center gap-2 ${isCheckinSuccess ? 'bg-[#A8E6CF]' : 'bg-gradient-to-r from-[#A8E6CF] to-[#D7BDE2] hover:scale-105 active:scale-95'}`}>
                           {isCheckinSuccess ? <><CheckCircle2 /> Đã ghi nhận!</> : 'Xác nhận check-in'}
                        </button>
                     </div>
                  </motion.div>

                  {/* Sleep History Chart */}
                  <motion.div initial={{ x: 20 }} animate={{ x: 0 }} className="bg-[#1A1A2E]/60 border border-white/10 rounded-[40px] p-6 shadow-2xl transition-all duration-300">
                     <h3 className="font-bold mb-4 flex items-center gap-2 text-[#D7BDE2]"><Activity size={18} /> Biểu đồ Giấc ngủ</h3>
                     <div className="h-48">
                        <Line data={{
                           labels: profile.healthHistory.slice(-7).map(h => {
                              if (!h.date) return '-';
                              const parts = h.date.split('/');
                              return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : h.date;
                           }),
                           datasets: [{
                              label: 'Giờ ngủ',
                              data: profile.healthHistory.slice(-7).map(h => h.sleep),
                              borderColor: '#D7BDE2',
                              backgroundColor: 'rgba(215, 189, 226, 0.1)',
                              fill: true,
                              tension: 0.4,
                              pointRadius: 4,
                              pointBackgroundColor: '#D7BDE2'
                           }]
                        }} options={{
                           responsive: true, maintainAspectRatio: false,
                           scales: { 
                             y: { min: 0, max: 15, display: false }, 
                             x: { grid: { display: false }, ticks: { color: '#666', font: { size: 9 } } } 
                           },
                           plugins: { legend: { display: false } }
                        }} />
                     </div>
                  </motion.div>
               </div>

               {/* Task Board Section */}
               <section className="space-y-4">
                  <div className="flex justify-between items-center">
                    <h2 className="text-xl font-black text-[#A8E6CF] flex items-center gap-2"><CheckSquare size={22} /> Multi-task Board</h2>
                    <button 
                      onClick={() => setTaskModal(true)} 
                      className="p-2 bg-[#A8E6CF]/20 text-[#A8E6CF] rounded-full hover:bg-[#A8E6CF]/30 transition-all shadow-[0_0_15px_rgba(168,230,207,0.2)] group"
                    >
                      <Plus size={20} className="group-hover:rotate-90 transition-transform duration-300" />
                    </button>
                  </div>
                  
                  <div className="grid gap-3">
                    {tasks.filter(t => !t.completed).length > 0 && (
                      <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest ml-2">Nhiệm vụ</p>
                    )}
                    {tasks.filter(t => !t.completed).map(task => (
                      <motion.div layout key={task.id} className="p-4 rounded-[32px] flex items-center gap-3 border transition-all duration-300 bg-[#1A1A2E]/60 border-white/10 shadow-sm">
                         <button onClick={() => toggleTask(task.id)} className="text-gray-500 hover:text-[#A8E6CF] transition-colors"><CheckSquare size={20} /></button>
                         <div className="flex-1 min-w-0" onClick={() => setViewingTask(task)}>
                            <p className="text-sm font-bold truncate">{task.title}</p>
                            <p className="text-[10px] text-gray-500">{task.createdAt}</p>
                         </div>
                         <button onClick={() => deleteTask(task.id)} className="text-red-400 hover:text-red-500 transition-colors"><Trash2 size={16} /></button>
                      </motion.div>
                    ))}

                    {tasks.filter(t => t.completed).length > 0 && (
                      <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest ml-2 mt-2">Đã xong</p>
                    )}
                    {tasks.filter(t => t.completed).map(task => (
                      <motion.div layout key={task.id} className="p-4 rounded-[32px] flex items-center gap-3 border transition-all duration-300 bg-[#A8E6CF]/5 border-[#A8E6CF]/10 opacity-50">
                         <button onClick={() => toggleTask(task.id)} className="text-[#A8E6CF]"><CheckSquare size={20} /></button>
                         <div className="flex-1 min-w-0" onClick={() => setViewingTask(task)}>
                            <p className="text-sm font-bold truncate line-through">{task.title}</p>
                            <p className="text-[10px] text-gray-500">{task.createdAt}</p>
                         </div>
                         <button onClick={() => deleteTask(task.id)} className="text-red-400 hover:text-red-500 transition-colors"><Trash2 size={16} /></button>
                      </motion.div>
                    ))}

                    {tasks.length === 0 && (
                      <div className="p-8 text-center border-2 border-dashed border-white/5 rounded-[32px] opacity-40">
                         <p className="text-xs font-bold uppercase tracking-widest">Chưa có nhiệm vụ nào hết nha!</p>
                      </div>
                    )}
                 </div>
               </section>

               {/* Diary Section */}
               <section className="space-y-4">
                    <div className="flex justify-between items-center">
                    <h2 className="text-xl font-black text-[#FFCCBC] flex items-center gap-2"><Book size={22} /> Nhật Ký</h2>
                    <button onClick={() => setShowAllDiary(true)} className="text-[10px] font-bold uppercase tracking-widest text-[#FFCCBC] hover:underline">Xem tất cả</button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {diaryEntries.length === 0 ? (
                      <div className="col-span-full p-8 text-center border-2 border-dashed border-white/5 rounded-[40px] opacity-40">
                         <p className="text-xs font-bold uppercase tracking-widest">Chưa có dữ liệu</p>
                      </div>
                    ) : (
                      diaryEntries.slice(0, 2).map(entry => (
                        <motion.div 
                          key={entry.id} 
                          whileHover={{ y: -5 }}
                          className="bg-[#1A1A2E]/60 p-5 rounded-[32px] border border-white/10 cursor-pointer shadow-lg hover:shadow-[#FFCCBC]/10 transition-all duration-300"
                          onClick={() => setViewingDiary(entry)}
                        >
                            <div className="flex justify-between mb-2"><span className="text-[10px] text-[#FFCCBC] font-bold uppercase">{entry.date}</span><ChevronRight size={14} className="text-gray-500" /></div>
                            <p className="text-xs line-clamp-2 leading-relaxed opacity-80">{entry.content}</p>
                        </motion.div>
                      ))
                    )}
                    <button 
                      onClick={() => handleSendMessage("Buddy ơi, mình muốn viết nhật ký hôm nay...")}
                      className="w-full py-4 bg-[#1A1A2E]/60 border border-white/10 rounded-2xl text-sm font-bold text-gray-400 flex items-center justify-center gap-2 hover:bg-white/5 transition-all duration-300"
                    >
                      <Plus size={16} /> Viết thêm điều gì đó...
                    </button>
                    </div>
               </section>

               {/* Gratitude Section */}
                <div className="bg-[#1A1A2E]/60 border border-white/10 rounded-[40px] p-6 shadow-2xl transition-all duration-300">
                    <h3 className="font-bold flex items-center gap-2 text-[#D7BDE2] mb-6"><Heart size={20} /> Gratitude Journal (Biết ơn)</h3>
                    <div className="space-y-4">
                       {gratitudeInputs.map((val, idx) => (
                          <div key={idx} className="relative">
                             <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[#D7BDE2] font-black">{idx + 1}</span>
                             <input 
                               value={val} 
                               onChange={e => {
                                  const newInputs = [...gratitudeInputs];
                                  newInputs[idx] = e.target.value;
                                  setGratitudeInputs(newInputs);
                               }}
                               placeholder="Viết điều bạn biết ơn..." 
                               className="w-full bg-black/20 border border-white/5 rounded-2xl pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-[#D7BDE2]/50 transition-all duration-300" 
                             />
                          </div>
                       ))}
                       <button onClick={submitGratitudeJournal} disabled={isGratitudeSubmitting} className={`w-full py-4 rounded-2xl font-black text-[#1A1A2E] shadow-xl transition-all flex items-center justify-center gap-2 ${isGratitudeSubmitting ? 'bg-[#D7BDE2]' : 'bg-gradient-to-r from-[#D7BDE2] to-[#FFCCBC] hover:scale-105 active:scale-95'}`}>
                          {isGratitudeSubmitting ? <><CheckCircle2 /> Đã lưu!</> : 'Lưu lại nhé!'}
                       </button>
                    </div>

                    <div className="mt-8 space-y-3">
                       <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Lịch sử biết ơn</p>
                       {profile.gratitudeHistory.length === 0 ? (
                          <p className="text-xs text-gray-600 italic">Chưa có dữ liệu</p>
                       ) : (
                          profile.gratitudeHistory.slice(0, 3).map(g => (
                             <div key={g.id} className="text-[11px] bg-white/5 p-2 rounded-xl border border-white/5 transition-all duration-300">
                                <span className="text-[9px] text-[#D7BDE2] font-bold mr-2">{g.date}</span>
                                <span className="opacity-70">{g.items[0]}...</span>
                             </div>
                          ))
                       )}
                    </div>
                </div>

                {/* Games Section */}
                <h2 className="text-xl font-black text-[#A8E6CF] flex items-center gap-2"><Gamepad2 size={22} /> Xả Stress</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <button onClick={() => setGameType('chess')} className={`p-6 rounded-[32px] border transition-all duration-300 text-left relative overflow-hidden group ${gameType === 'chess' ? 'bg-[#D7BDE2]/30 border-[#D7BDE2]' : 'bg-[#1A1A2E]/60 border-white/10 hover:border-[#D7BDE2]/50 shadow-sm'}`}>
                    <span className="text-2xl mb-2 block group-hover:scale-125 transition-transform">♟️</span>
                    <p className="font-bold">Cờ Vua</p>
                    <div className="absolute top-0 right-0 w-16 h-16 bg-[#D7BDE2]/10 blur-xl -z-10"></div>
                  </button>
                  <button onClick={() => { setGameType('bingo'); resetBingo(); }} className={`p-6 rounded-[32px] border transition-all duration-300 text-left relative overflow-hidden group ${gameType === 'bingo' ? 'bg-[#FFCCBC]/30 border-[#FFCCBC]' : 'bg-[#1A1A2E]/60 border-white/10 hover:border-[#FFCCBC]/50 shadow-sm'}`}>
                    <span className="text-2xl mb-2 block group-hover:scale-125 transition-transform">🎲</span>
                    <p className="font-bold">Bingo</p>
                    <div className="absolute top-0 right-0 w-16 h-16 bg-[#FFCCBC]/10 blur-xl -z-10"></div>
                  </button>
                  <button onClick={() => { setGameType('breathing'); startBreathing(); }} className={`p-6 rounded-[32px] border transition-all duration-300 text-left relative overflow-hidden group ${gameType === 'breathing' ? 'bg-[#A8E6CF]/30 border-[#A8E6CF]' : 'bg-[#1A1A2E]/60 border-white/10 hover:border-[#A8E6CF]/50 shadow-sm'}`}>
                    <span className="text-2xl mb-2 block group-hover:scale-125 transition-transform">🎈</span>
                    <p className="font-bold">Hơi Thở</p>
                    <div className="absolute top-0 right-0 w-16 h-16 bg-[#A8E6CF]/10 blur-xl -z-10"></div>
                  </button>
                </div>

                <AnimatePresence>
                  {gameType === 'chess' && (
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="p-4 bg-[#1A1A2E]/90 rounded-[40px] border border-white/10 shadow-2xl relative transition-all duration-300">
                      <button onClick={() => setGameType('none')} className="absolute top-4 right-4 z-10 p-2 bg-red-500/10 text-red-500 rounded-full hover:bg-red-500/20 transition-all"><X size={20} /></button>
                      <div className="max-w-[320px] mx-auto">
                        <Chessboard position={game.fen()} onPieceDrop={onDrop} boardOrientation="white" customBoardStyle={{ borderRadius: '16px' }} />
                      </div>
                    </motion.div>
                  )}
                  {gameType === 'bingo' && (
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="p-8 bg-[#1A1A2E]/90 rounded-[40px] border border-white/10 shadow-2xl relative text-center transition-all duration-300">
                      <button onClick={() => setGameType('none')} className="absolute top-4 right-4 z-10 p-2 bg-red-500/10 text-red-500 rounded-full hover:bg-red-500/20 transition-all"><X size={20} /></button>
                      <h3 className="text-sm font-bold text-[#FFCCBC] mb-6 uppercase tracking-widest">Bingo 3x3 với Buddy</h3>
                      <div className="grid grid-cols-3 gap-3 max-w-[240px] mx-auto">
                        {Array(9).fill(0).map((_, i) => (
                          <button 
                            key={i} 
                            onClick={() => handleBingoMove(i)}
                            className={`aspect-square rounded-2xl border-2 transition-all flex items-center justify-center text-2xl ${bingo.userChecked.includes(i) ? 'bg-[#A8E6CF]/20 border-[#A8E6CF] shadow-[0_0_15px_rgba(168,230,207,0.3)]' : bingo.buddyChecked.includes(i) ? 'bg-red-500/20 border-red-500 shadow-[0_0_15px_rgba(239,68,68,0.3)]' : 'bg-white/5 border-white/10 hover:border-[#FFCCBC]/50'}`}
                          >
                            {bingo.userChecked.includes(i) ? '❌' : bingo.buddyChecked.includes(i) ? '⭕' : ''}
                          </button>
                        ))}
                      </div>
                      {bingo.winner && (
                        <motion.div initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mt-6">
                           <p className={`text-lg font-black ${bingo.winner === 'user' ? 'text-[#A8E6CF]' : bingo.winner === 'draw' ? 'text-gray-400' : 'text-red-500'}`}>
                             {bingo.winner === 'user' ? 'BẠN THẮNG RỒI! 🎉' : bingo.winner === 'draw' ? 'HÒA RỒI NÈ! 🤝' : 'BUDDY THẮNG NÈ! 😜'}
                           </p>
                           <button onClick={resetBingo} className="mt-3 text-[10px] font-bold uppercase tracking-widest bg-[#FFCCBC]/10 text-[#FFCCBC] px-4 py-2 rounded-xl border border-[#FFCCBC]/20">Chơi lại</button>
                        </motion.div>
                      )}
                    </motion.div>
                  )}
                  {gameType === 'breathing' && (
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="p-12 text-center bg-[#1A1A2E]/90 rounded-[40px] border border-white/10 flex flex-col items-center gap-8 relative shadow-2xl transition-all duration-300">
                      <button onClick={() => { setGameType('none'); setBreathingPhase('idle'); }} className="absolute top-4 right-4 z-10 p-2 bg-red-500/20 text-red-500 rounded-full hover:bg-red-500/30 transition-all"><X size={20} /></button>
                      <div className="text-xs text-gray-400 font-medium mb-2">Hít vào 4s → Giữ 7s → Thở ra 8s</div>
                      <div className="relative w-48 h-48 flex items-center justify-center">
                        <motion.div 
                          animate={{ 
                            scale: breathingPhase === 'inhale' ? 1.5 : breathingPhase === 'hold' ? 1.5 : breathingPhase === 'exhale' ? 1 : 1,
                            backgroundColor: breathingPhase === 'inhale' ? '#A8E6CF' : breathingPhase === 'hold' ? '#D7BDE2' : breathingPhase === 'exhale' ? '#FFCCBC' : '#A8E6CF'
                          }}
                          transition={{ 
                            duration: breathingPhase === 'inhale' ? 4 : breathingPhase === 'hold' ? 7 : breathingPhase === 'exhale' ? 8 : 1,
                            ease: "easeInOut"
                          }}
                          className="w-24 h-24 rounded-full shadow-[0_0_50px_rgba(168,230,207,0.4)]"
                        />
                        <div className="absolute inset-0 flex items-center justify-center">
                          <p className="text-sm font-black text-[#1A1A2E] drop-shadow-md text-center px-4">{breathingText}</p>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
            </motion.div>
          )}

          {activeTab === 'profile' && (
            <motion.div key="profile" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="h-full overflow-y-auto p-6 pb-24 space-y-6">
               <div className="bg-[#1A1A2E]/60 border border-white/10 rounded-[40px] p-8 relative overflow-hidden transition-all duration-300">
                <div className="absolute top-0 right-0 w-32 h-32 bg-[#D7BDE2]/10 blur-3xl -z-10"></div>
                <div className="flex flex-col items-center gap-4 mb-8">
                   <div className="w-24 h-24 rounded-full border-4 border-[#FFCCBC]/50 p-1 bg-gradient-to-tr from-[#A8E6CF] to-[#D7BDE2] shadow-xl">
                     <img src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${profile.name}`} className="w-full h-full rounded-full bg-black/40" />
                   </div>
                   <div className="flex items-center gap-2">
                      <input value={profile.name} onChange={e => setProfile({...profile, name: e.target.value})} className="bg-transparent text-2xl font-black text-center focus:outline-none border-b border-white/10 pb-1" />
                      <Edit3 size={16} className="text-gray-400" />
                   </div>
                </div>

                {/* Mood Tracker Section */}
                <div className="mb-8 space-y-4">
                   <div className="flex justify-between items-end">
                      <h3 className="text-sm font-bold text-[#A8E6CF] uppercase tracking-widest">Mood Tracker</h3>
                   </div>

                   <div className="bg-[#1A1A2E]/40 rounded-3xl p-4 border border-white/10 h-48 flex items-center justify-center transition-all duration-300">
                      {messages.length <= 1 ? (
                        <div className="text-center space-y-2">
                           <Activity size={32} className="text-gray-600 mx-auto opacity-40" />
                           <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">Chưa có dữ liệu</p>
                           <p className="text-[10px] text-gray-500">Hãy trò chuyện với Buddy nhiều hơn để mình theo dõi tâm trạng cho bạn nhé!</p>
                        </div>
                      ) : (
                        <Line data={{
                          labels: moodHistory.map(m => m.date),
                          datasets: [{
                             label: 'Tâm trạng',
                             data: moodHistory.map(m => m.value),
                             borderColor: '#A8E6CF',
                             backgroundColor: 'rgba(168, 230, 207, 0.1)',
                             fill: true,
                             tension: 0.4,
                             pointRadius: 4,
                             pointBackgroundColor: '#A8E6CF'
                          }]
                        }} options={{
                          responsive: true, maintainAspectRatio: false,
                          scales: { 
                            y: { min: 0, max: 100, display: false }, 
                            x: { grid: { display: false }, ticks: { color: '#666', font: { size: 9 } } } 
                          },
                          plugins: { legend: { display: false } }
                        }} />
                      )}
                   </div>

                   {/* Current Mood Display */}
                   {messages.length > 1 && (
                     <div className="mt-4 p-5 bg-[#1A1A2E]/60 rounded-[32px] border border-white/10 transition-all duration-300 shadow-xl">
                        <div className="flex justify-between items-center mb-3">
                           <span className="text-[10px] text-gray-400 font-bold uppercase tracking-[0.2em]">Mood hiện tại</span>
                           <span className="text-3xl font-black text-[#A8E6CF] drop-shadow-[0_0_10px_rgba(168,230,207,0.8)]">
                             {moodHistory[moodHistory.length - 1].value}%
                           </span>
                        </div>
                        <div className="w-full h-3 bg-black/40 rounded-full overflow-hidden p-[2px]">
                           <motion.div 
                             initial={{ width: 0 }}
                             animate={{ width: `${moodHistory[moodHistory.length - 1].value}%` }}
                             className="h-full rounded-full bg-gradient-to-r from-[#A8E6CF] via-[#A8E6CF] to-[#emerald-300] shadow-[0_0_20px_rgba(168,230,207,0.6)]"
                           />
                        </div>
                     </div>
                   )}
                </div>
                
                <div className="space-y-8">
                  <div>
                    <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-4">Chế độ giao tiếp (Chat Mode)</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                     {[
                        { id: 'TeenBad', label: 'Teen (have bad word) 🤟🗯️' },
                        { id: 'TeenNoBad', label: 'Teen (no bad word) 🤟✨' },
                        { id: 'Friendly', label: 'Friendly (cậu-tớ) 😊🤝' },
                        { id: 'Polite', label: 'Polite 🎩📜' }
                      ].map(mode => (
                        <button 
                          key={mode.id} 
                          onClick={() => {
                            setProfile({...profile, mode: mode.id as MoodMode});
                            handleSendMessage(`Mày ơi, đổi qua chế độ ${mode.label} nói chuyện nha!`);
                          }} 
                          className={`py-4 px-6 rounded-2xl border transition-all text-xs font-bold text-left flex items-center justify-between ${profile.mode === mode.id ? 'border-[#A8E6CF] bg-[#A8E6CF]/20 text-[#A8E6CF] shadow-lg' : 'border-white/5 bg-white/5 text-gray-500'}`}
                        >
                          {mode.label}
                          {profile.mode === mode.id && <CheckCircle2 size={16} />}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <ListEditor label="Điểm mạnh" items={profile.strengths} onUpdate={items => setProfile({...profile, strengths: items})} isEmptyState={messages.length <= 1 && profile.strengths.length === 0} />
                    <ListEditor label="Điểm yếu" items={profile.weaknesses} onUpdate={items => setProfile({...profile, weaknesses: items})} isEmptyState={messages.length <= 1 && profile.weaknesses.length === 0} />
                    <ListEditor label="Sở thích" items={profile.interests} onUpdate={items => setProfile({...profile, interests: items})} isEmptyState={messages.length <= 1 && profile.interests.length === 0} />
                    <ListEditor label="Sở thích cá nhân" items={profile.personalInterests} onUpdate={items => setProfile({...profile, personalInterests: items})} isEmptyState={messages.length <= 1 && profile.personalInterests.length === 0} />
                    
                    {messages.length <= 1 && (
                      <div className="p-4 bg-orange-500/10 border border-orange-500/20 rounded-3xl text-center transition-all duration-300">
                         <p className="text-[10px] text-orange-600 dark:text-orange-400 font-bold uppercase">Buddy Note</p>
                         <p className="text-[11px] text-orange-500 dark:text-orange-300/80 mt-1">Mình chưa biết nhiều về bạn. Hãy trò chuyện với mình để mình tự cập nhật hồ sơ cho bạn nhé! 😉</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <nav className="h-24 bg-[#1A1A2E]/90 backdrop-blur-3xl border-t border-white/10 flex items-center justify-around px-4 z-50 transition-all duration-300">
        <NavButton active={activeTab === 'buddy'} onClick={() => setActiveTab('buddy')} icon={<MessageCircle size={24} />} label="Buddy" color="#A8E6CF" />
        <NavButton active={activeTab === 'health'} onClick={() => setActiveTab('health')} icon={<Heart size={24} />} label="Chill" color="#D7BDE2" />
        <NavButton active={activeTab === 'profile'} onClick={() => setActiveTab('profile')} icon={<User size={24} />} label="Tôi" color="#FFCCBC" />
      </nav>

      <AnimatePresence>
        {/* Full Diary List Modal */}
        {showAllDiary && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[110] bg-black/80 dark:bg-black/95 backdrop-blur-xl flex items-center justify-center p-6">
              <div className="bg-white dark:bg-[#1e1e1e] border border-gray-200 dark:border-[#6a1b9a] rounded-[40px] p-8 max-w-2xl w-full shadow-2xl h-[80vh] flex flex-col transition-all duration-300">
                  <div className="flex justify-between items-center mb-6">
                      <h2 className="text-2xl font-black text-orange-600 dark:text-orange-500">Toàn bộ Nhật Ký</h2>
                      <button onClick={() => setShowAllDiary(false)} className="p-2 bg-gray-100 dark:bg-white/5 rounded-full transition-all duration-300"><X size={20} /></button>
                  </div>
                  <div className="flex-1 overflow-y-auto pr-2 space-y-4">
                      {diaryEntries.map(entry => (
                        <div 
                          key={entry.id} 
                          onClick={() => { setViewingDiary(entry); setShowAllDiary(false); }}
                          className="p-4 bg-gray-100 dark:bg-white/5 rounded-2xl border border-gray-200 dark:border-white/5 cursor-pointer hover:bg-gray-200 dark:hover:bg-white/10 transition-all duration-300"
                        >
                           <p className="text-[10px] text-orange-600 dark:text-orange-400 font-bold mb-1 uppercase">{entry.date}</p>
                           <p className="text-sm opacity-70 line-clamp-1">{entry.content}</p>
                        </div>
                      ))}
                  </div>
              </div>
          </motion.div>
        )}

        {taskModal && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[100] bg-black/60 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-6">
                <div className="bg-white dark:bg-[#1e1e1e] border border-gray-200 dark:border-[#6a1b9a] rounded-[40px] p-8 max-w-sm w-full shadow-2xl transition-all duration-300">
                    <h2 className="text-xl font-black mb-6 text-purple-600 dark:text-purple-500">Thêm Task Mới</h2>
                    <input value={newTask.title} onChange={e => setNewTask({...newTask, title: e.target.value})} placeholder="Tên task..." className="w-full bg-gray-100 dark:bg-black/20 border border-gray-200 dark:border-white/10 rounded-2xl px-4 py-3 mb-4 focus:outline-none transition-all duration-300" />
                    <textarea value={newTask.description} onChange={e => setNewTask({...newTask, description: e.target.value})} placeholder="Mô tả..." rows={3} className="w-full bg-gray-100 dark:bg-black/20 border border-gray-200 dark:border-white/10 rounded-2xl px-4 py-3 focus:outline-none resize-none transition-all duration-300" />
                    <div className="flex gap-3 mt-8">
                        <button onClick={() => setTaskModal(false)} className="flex-1 py-3 bg-gray-100 dark:bg-white/5 rounded-2xl font-bold text-gray-500 dark:text-gray-400 transition-all">Hủy</button>
                        <button onClick={handleAddTask} className="flex-1 py-3 bg-purple-600 text-white rounded-2xl font-bold shadow-lg shadow-purple-600/20 transition-all">Lưu</button>
                    </div>
                </div>
            </motion.div>
        )}
        {viewingDiary && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[110] bg-black/80 dark:bg-black/95 backdrop-blur-xl flex items-center justify-center p-6" onClick={() => setViewingDiary(null)}>
                <div className="bg-white dark:bg-[#1e1e1e] border border-gray-200 dark:border-[#6a1b9a] rounded-[40px] p-8 max-w-sm w-full shadow-2xl overflow-y-auto max-h-[80vh] transition-all duration-300" onClick={e => e.stopPropagation()}>
                    <div className="flex justify-between items-center mb-6"><span className="text-xs text-orange-600 dark:text-orange-400 font-bold uppercase">{viewingDiary.date}</span><button onClick={() => setViewingDiary(null)}><X size={20} className="text-gray-400 dark:text-gray-500" /></button></div>
                    <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{viewingDiary.content}</p>
                    <button onClick={() => setViewingDiary(null)} className="w-full mt-10 py-4 bg-orange-500/10 dark:bg-orange-500/20 text-orange-600 dark:text-orange-400 border border-orange-500/20 dark:border-orange-500/30 rounded-2xl font-bold shadow-lg shadow-orange-500/10 transition-all duration-300">Xong</button>
                </div>
            </motion.div>
        )}
        {showEmergency && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-6">
            <div className="bg-[#1A1A2E] border-2 border-red-600 rounded-[40px] p-8 max-w-sm w-full shadow-[0_0_50px_rgba(220,38,38,0.2)] text-center transition-all duration-300">
               <AlertTriangle size={48} className="text-red-500 mx-auto mb-4" />
               <h2 className="text-xl font-black italic text-red-500 mb-2 uppercase">BẠN ĐANG KHÔNG ỔN HẢ?</h2>
               <p className="text-sm text-gray-400 mb-6">Bạn ở đây với mình nha, tâm trạng mình không được tốt.</p>
               <div className="space-y-3">
                 <a href="tel:115" className="flex justify-between p-4 bg-red-600 text-white rounded-2xl font-black"><span>CẤP CỨU</span><span>115</span></a>
                 <a href="tel:19006233" className="flex justify-between p-4 bg-white/5 border border-white/10 rounded-2xl font-bold"><span>Hỗ trợ tâm lý (1900 6233)</span><span>Gọi</span></a>
                 <a href="tel:111" className="flex justify-between p-4 bg-white/5 border border-white/10 rounded-2xl font-bold"><span>Bảo vệ trẻ em (111)</span><span>Gọi</span></a>
                 <button onClick={() => setShowEmergency(false)} className="w-full mt-4 py-4 bg-white/5 rounded-2xl font-bold uppercase tracking-widest text-[10px] text-gray-400">Mình ổn rồi</button>
               </div>
            </div>
          </motion.div>
        )}

        {showReminderModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[120] bg-blue-950/80 backdrop-blur-2xl flex items-center justify-center p-6">
            <div className="bg-white dark:bg-[#1e1e1e] border-2 border-green-500/20 dark:border-green-500/30 rounded-[40px] p-8 max-w-sm w-full shadow-[0_0_50px_rgba(34,197,94,0.1)] text-center transition-all duration-300">
               <Coffee size={48} className="text-green-600 dark:text-green-500 mx-auto mb-4 animate-bounce" />
               <h2 className="text-xl font-black italic text-green-600 dark:text-green-500 mb-4 uppercase tracking-tight">
                 BẠN NGHỈ NGƠI TÍ NHÉ?
               </h2>
               <p className="text-sm text-gray-500 dark:text-gray-400 mb-8 leading-relaxed">
                 {profile.mode === 'Polite' 
                   ? 'Bạn đã ngồi máy tính khá lâu rồi. Hãy ra ngoài hít thở không khí một chút, tôi sẽ đợi bạn quay lại nhé!' 
                   : 'Bạn ngồi lâu quá rồi đó, ra ngoài hít thở tí đi cho tỉnh người. Mình chờ bạn về nha! 🌿'}
               </p>
               <div className="space-y-3">
                 <button 
                   onClick={() => { setShowReminderModal(false); setLastReminderTime(Date.now()); }} 
                   className="w-full py-4 bg-green-600 text-white rounded-2xl font-black shadow-lg shadow-green-500/20"
                 >
                   Đã ra ngoài
                 </button>
                 <button 
                   onClick={() => { setShowReminderModal(false); setLastReminderTime(Date.now() - 30 * 60 * 1000); }} 
                   className="w-full py-4 bg-gray-100 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-2xl font-bold text-gray-500 dark:text-gray-400 transition-all duration-300"
                 >
                   Nhắc sau 30p
                 </button>
               </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const NavButton = ({ active, onClick, icon, label, color }: any) => {
  const colors = {
    green: 'text-[#A8E6CF]',
    purple: 'text-[#D7BDE2]',
    orange: 'text-[#FFCCBC]'
  };
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-1 transition-all duration-300 ${active ? `${(colors as any)[color]} scale-110` : 'text-gray-500 opacity-50'}`}>
      <div className={`p-3 rounded-2xl transition-all duration-300 ${active ? `bg-white/5 border border-white/10 shadow-lg` : ''}`}>{icon}</div>
      <span className={`text-[8px] font-black uppercase tracking-widest ${active ? 'opacity-100' : 'opacity-0 translate-y-1'}`}>{label}</span>
    </button>
  );
};

export default App;
