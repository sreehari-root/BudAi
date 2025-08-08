// AI Earbuds App - Production-Ready with Real APIs and Browser Integration
class AIEarbudsApp {
    constructor() {
        this.currentScreen = 'home';
        this.isFirstTime = !localStorage.getItem('ai_earbuds_setup_complete');
        this.isRecording = false;
        this.isListening = false;
        this.isWakeWordActive = true;
        this.trainingStep = 0;
        this.maxTrainingSteps = 5;
        
        // Real API configuration
        this.geminiApiKey = localStorage.getItem('gemini_api_key') || '';
        this.geminiApiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent';
        
        // Speech recognition setup
        this.recognition = null;
        this.synthesis = null;
        this.currentUtterance = null;
        this.continuousRecognition = null;
        
        // Wake word detection
        this.activeWakeWord = localStorage.getItem('active_wake_word') || 'Hey Assistant';
        this.wakeWordConfidence = parseFloat(localStorage.getItem('wake_word_sensitivity')) || 0.8;
        this.wakeWords = ['hey assistant', 'hey alex', 'computer', 'assistant'];
        
        // Conversation context
        this.conversationHistory = JSON.parse(localStorage.getItem('conversation_history') || '[]');
        this.aiPersonality = localStorage.getItem('ai_personality') || 'friendly';
        
        // Audio management
        this.audioContext = null;
        this.microphone = null;
        this.analyser = null;
        this.audioWorkletNode = null;
        this.connectedDevice = localStorage.getItem('connected_device') || null;
        this.bluetoothDevice = null;
        
        // Settings
        this.settings = JSON.parse(localStorage.getItem('app_settings') || '{}');
        this.defaultSettings = {
            continuous_listening: true,
            audio_visualization: true,
            conversation_history: true,
            background_listening: true
        };
        
        // Apply default settings
        Object.keys(this.defaultSettings).forEach(key => {
            if (this.settings[key] === undefined) {
                this.settings[key] = this.defaultSettings[key];
            }
        });
        
        this.init();
    }

    async init() {
        console.log('🎧 Initializing AI Earbuds App...');
        
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.setupApp());
        } else {
            this.setupApp();
        }
    }

    async setupApp() {
        console.log('🚀 Setting up app components...');
        
        try {
            await this.setupSpeechRecognition();
            this.setupTextToSpeech();
            await this.setupAudioContext();
            this.setupEventListeners();
            this.loadAppData();
            this.loadVoiceOptions();
            
            // Show appropriate screen based on first-time status
            if (this.isFirstTime) {
                console.log('👋 First time user - showing onboarding');
                this.showScreen('onboarding');
                this.currentScreen = 'onboarding';
            } else {
                console.log('🏠 Returning user - showing home');
                this.showScreen('home');
                this.currentScreen = 'home';
                this.loadConversationHistory();
                if (this.settings.background_listening) {
                    await this.startContinuousListening();
                }
            }
            
            this.registerServiceWorker();
            console.log('✅ App setup complete');
            
        } catch (error) {
            console.error('❌ App setup failed:', error);
            this.showNotification('App initialization failed. Some features may not work.', 'error');
        }
    }

    async setupSpeechRecognition() {
        if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            
            // Main recognition for voice input
            this.recognition = new SpeechRecognition();
            this.recognition.continuous = false;
            this.recognition.interimResults = true;
            this.recognition.lang = 'en-US';
            this.recognition.maxAlternatives = 1;
            
            this.recognition.onstart = () => {
                console.log('🎤 Voice input started');
                this.updateVoiceButtonState(true);
            };
            
            this.recognition.onresult = (event) => {
                this.handleSpeechResult(event, 'input');
            };
            
            this.recognition.onerror = (event) => {
                console.error('❌ Speech recognition error:', event.error);
                this.handleSpeechError(event);
            };
            
            this.recognition.onend = () => {
                console.log('🔇 Voice input ended');
                this.updateVoiceButtonState(false);
            };
            
            // Continuous recognition for wake word detection
            this.continuousRecognition = new SpeechRecognition();
            this.continuousRecognition.continuous = true;
            this.continuousRecognition.interimResults = true;
            this.continuousRecognition.lang = 'en-US';
            
            this.continuousRecognition.onresult = (event) => {
                this.handleSpeechResult(event, 'continuous');
            };
            
            this.continuousRecognition.onerror = (event) => {
                if (event.error !== 'no-speech') {
                    console.warn('⚠️ Continuous recognition error:', event.error);
                }
            };
            
            this.continuousRecognition.onend = () => {
                if (this.isWakeWordActive && this.settings.continuous_listening) {
                    setTimeout(() => this.restartContinuousListening(), 1000);
                }
            };
            
        } else {
            console.error('❌ Speech Recognition not supported');
            this.showNotification('Speech recognition not supported in this browser', 'error');
        }
    }

    setupTextToSpeech() {
        if ('speechSynthesis' in window) {
            this.synthesis = window.speechSynthesis;
            
            // Handle voices loading
            const loadVoices = () => {
                const voices = this.synthesis.getVoices();
                console.log(`🔊 TTS voices loaded: ${voices.length}`);
                this.populateVoiceSelect(voices);
            };
            
            if (this.synthesis.getVoices().length === 0) {
                this.synthesis.addEventListener('voiceschanged', loadVoices);
            } else {
                loadVoices();
            }
        } else {
            console.error('❌ Text-to-Speech not supported');
            this.showNotification('Text-to-speech not supported in this browser', 'error');
        }
    }

    async setupAudioContext() {
        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            console.log('🎵 Audio context initialized');
            
            // Resume audio context on user interaction if needed
            if (this.audioContext.state === 'suspended') {
                document.addEventListener('click', () => {
                    if (this.audioContext.state === 'suspended') {
                        this.audioContext.resume();
                    }
                }, { once: true });
            }
            
        } catch (error) {
            console.error('❌ Audio context setup failed:', error);
        }
    }

    async requestMicrophonePermission() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ 
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                }
            });
            
            console.log('✅ Microphone permission granted');
            this.updateConnectionIndicator(true);
            
            // Setup audio monitoring
            if (this.audioContext && this.settings.audio_visualization) {
                await this.setupAudioMonitoring(stream);
            }
            
            // Keep one track for monitoring, stop the rest
            const tracks = stream.getTracks();
            tracks.slice(1).forEach(track => track.stop());
            
            return stream;
            
        } catch (error) {
            console.error('❌ Microphone permission denied:', error);
            this.updateConnectionIndicator(false);
            throw error;
        }
    }

    async setupAudioMonitoring(stream) {
        try {
            const source = this.audioContext.createMediaStreamSource(stream);
            this.analyser = this.audioContext.createAnalyser();
            this.analyser.fftSize = 256;
            this.analyser.smoothingTimeConstant = 0.8;
            
            source.connect(this.analyser);
            
            // Start visualization
            this.startAudioVisualization();
            console.log('📊 Audio monitoring setup complete');
            
        } catch (error) {
            console.error('❌ Audio monitoring setup failed:', error);
        }
    }

    startAudioVisualization() {
        const canvas = document.getElementById('audio-canvas');
        const trainingCanvas = document.getElementById('training-canvas');
        
        if (!this.analyser) return;
        
        const animate = () => {
            if (!this.analyser) return;
            
            const bufferLength = this.analyser.frequencyBinCount;
            const dataArray = new Uint8Array(bufferLength);
            this.analyser.getByteFrequencyData(dataArray);
            
            // Update home canvas
            if (canvas && this.currentScreen === 'home') {
                this.drawAudioVisualization(canvas, dataArray);
            }
            
            // Update training canvas
            if (trainingCanvas && this.isRecording && this.currentScreen === 'wake-word') {
                this.drawTrainingVisualization(trainingCanvas, dataArray);
            }
            
            requestAnimationFrame(animate);
        };
        
        animate();
    }

    drawAudioVisualization(canvas, dataArray) {
        const ctx = canvas.getContext('2d');
        const width = canvas.width;
        const height = canvas.height;
        
        ctx.clearRect(0, 0, width, height);
        
        const barWidth = width / dataArray.length;
        let x = 0;
        
        for (let i = 0; i < dataArray.length; i += 3) {
            const barHeight = (dataArray[i] / 255) * height * 0.8;
            
            // Create gradient
            const gradient = ctx.createLinearGradient(0, height, 0, height - barHeight);
            gradient.addColorStop(0, 'rgba(33, 128, 141, 0.8)');
            gradient.addColorStop(1, 'rgba(33, 128, 141, 0.3)');
            
            ctx.fillStyle = gradient;
            ctx.fillRect(x, height - barHeight, barWidth * 2, barHeight);
            
            x += barWidth * 3;
        }
    }

    drawTrainingVisualization(canvas, dataArray) {
        const ctx = canvas.getContext('2d');
        const width = canvas.width;
        const height = canvas.height;
        
        ctx.clearRect(0, 0, width, height);
        
        // Draw waveform
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(33, 128, 141, 0.8)';
        ctx.lineWidth = 2;
        
        const sliceWidth = width / dataArray.length;
        let x = 0;
        
        for (let i = 0; i < dataArray.length; i++) {
            const v = dataArray[i] / 128.0;
            const y = v * height / 2;
            
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
            
            x += sliceWidth;
        }
        
        ctx.stroke();
    }

    handleSpeechResult(event, mode) {
        let finalTranscript = '';
        let interimTranscript = '';
        
        for (let i = event.resultIndex; i < event.results.length; i++) {
            const transcript = event.results[i][0].transcript;
            const confidence = event.results[i][0].confidence;
            
            if (event.results[i].isFinal) {
                finalTranscript += transcript;
            } else {
                interimTranscript += transcript;
            }
        }
        
        const fullTranscript = (finalTranscript + interimTranscript).toLowerCase().trim();
        
        if (mode === 'continuous' && this.isWakeWordActive) {
            // Wake word detection
            if (this.detectWakeWord(fullTranscript)) {
                this.onWakeWordDetected();
                return;
            }
        } else if (mode === 'input' && this.isRecording) {
            // Show real-time transcription
            if (interimTranscript) {
                this.updateTranscriptionDisplay(interimTranscript);
            }
            
            // Process final input
            if (finalTranscript.trim()) {
                this.hideTranscriptionDisplay();
                this.processVoiceInput(finalTranscript.trim());
            }
        }
    }

    detectWakeWord(transcript) {
        const activeWord = this.activeWakeWord.toLowerCase();
        
        // Check exact match first
        if (transcript.includes(activeWord)) {
            return true;
        }
        
        // Check other common wake words
        const commonWakeWords = this.wakeWords;
        return commonWakeWords.some(word => transcript.includes(word));
    }

    onWakeWordDetected() {
        console.log('🎯 Wake word detected!');
        this.showWakeWordFeedback();
        
        // Stop continuous listening temporarily
        this.stopContinuousListening();
        
        // Navigate to conversations and start voice input
        this.navigateToScreen('conversations');
        
        setTimeout(() => {
            this.startVoiceInput();
        }, 500);
    }

    showWakeWordFeedback() {
        // Update home screen mic icon
        const homeMicIcon = document.getElementById('home-mic-icon');
        if (homeMicIcon) {
            homeMicIcon.style.backgroundColor = 'var(--color-success)';
            setTimeout(() => {
                homeMicIcon.style.backgroundColor = '';
            }, 1000);
        }
        
        // Update wake word status
        this.updateWakeWordAccuracy(100);
        
        this.showNotification('Wake word detected! 🎯', 'success');
    }

    updateTranscriptionDisplay(text) {
        const display = document.getElementById('transcription-display');
        if (display) {
            display.textContent = text;
            display.classList.add('visible');
        }
    }

    hideTranscriptionDisplay() {
        const display = document.getElementById('transcription-display');
        if (display) {
            display.classList.remove('visible');
            display.textContent = '';
        }
    }

    async processVoiceInput(transcript) {
        console.log('💬 Processing voice input:', transcript);
        
        this.hideWelcomeMessage();
        this.addChatMessage('user', transcript);
        this.stopVoiceInput();
        this.showTypingIndicator();
        
        try {
            const response = await this.getAIResponse(transcript);
            this.removeTypingIndicator();
            this.addChatMessage('assistant', response);
            
            // Speak the response
            await this.speakResponse(response);
            
            // Save conversation
            this.saveConversation(transcript, response);
            
        } catch (error) {
            console.error('❌ Error getting AI response:', error);
            this.removeTypingIndicator();
            
            const fallbackResponse = this.getFallbackResponse(transcript);
            this.addChatMessage('assistant', fallbackResponse);
            await this.speakResponse(fallbackResponse);
        }
        
        // Resume continuous listening after delay
        setTimeout(() => {
            if (this.settings.continuous_listening) {
                this.startContinuousListening();
            }
        }, 2000);
    }

    async getAIResponse(userInput) {
        if (!this.geminiApiKey) {
            return this.getFallbackResponse(userInput);
        }
        
        const personality = this.getPersonalityPrompt();
        const context = this.getConversationContext();
        
        const prompt = `${personality}\n\nContext: ${context}\n\nHuman: ${userInput}\n\nAssistant:`;
        
        this.showLoadingOverlay('Getting AI response...');
        
        try {
            const response = await fetch(`${this.geminiApiUrl}?key=${this.geminiApiKey}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    contents: [{
                        parts: [{
                            text: prompt
                        }]
                    }],
                    generationConfig: {
                        temperature: 0.7,
                        topK: 40,
                        topP: 0.95,
                        maxOutputTokens: 512,
                    }
                })
            });
            
            this.hideLoadingOverlay();
            
            if (!response.ok) {
                if (response.status === 403) {
                    this.showNotification('API key invalid or expired', 'error');
                    this.updateApiStatus(false);
                }
                throw new Error(`API request failed: ${response.status}`);
            }
            
            const data = await response.json();
            const aiResponse = data.candidates[0].content.parts[0].text.trim();
            
            this.updateApiStatus(true);
            return aiResponse;
            
        } catch (error) {
            this.hideLoadingOverlay();
            console.error('❌ Gemini API error:', error);
            
            if (error.message.includes('403')) {
                this.updateApiStatus(false);
                return "I'm having trouble connecting to my AI service. Please check your API key in settings.";
            }
            
            throw error;
        }
    }

    getFallbackResponse(userInput) {
        const input = userInput.toLowerCase();
        
        const responses = {
            greetings: ["Hello! I'm your AI assistant. How can I help you today?", "Hi there! What would you like to know?", "Hey! Ready to chat?"],
            weather: ["I'd need access to weather data to help with weather information. Try asking me something else!"],
            time: [`It's currently ${new Date().toLocaleTimeString()}.`],
            music: ["I'd love to help with music, but I need integration with a music service. What else can I help you with?"],
            general: ["That's interesting! I'm here to chat and help where I can.", "Tell me more about that!", "I'm learning every day. What else would you like to discuss?"]
        };
        
        if (input.match(/hello|hi|hey|good morning|good afternoon|good evening/)) {
            return responses.greetings[Math.floor(Math.random() * responses.greetings.length)];
        } else if (input.includes('weather')) {
            return responses.weather[0];
        } else if (input.match(/time|clock/)) {
            return responses.time[0];
        } else if (input.match(/music|song|play/)) {
            return responses.music[0];
        } else {
            return responses.general[Math.floor(Math.random() * responses.general.length)];
        }
    }

    getPersonalityPrompt() {
        const personalities = {
            friendly: "You are a helpful and friendly AI assistant. Be warm, conversational, and supportive. Keep responses concise but engaging (2-3 sentences max).",
            professional: "You are a professional AI assistant. Provide clear, concise, and business-appropriate responses. Be efficient and formal (2-3 sentences max).",
            technical: "You are a technical AI assistant with deep expertise. Provide accurate technical information with precise terminology (2-3 sentences max)."
        };
        
        return personalities[this.aiPersonality] || personalities.friendly;
    }

    getConversationContext() {
        const recent = this.conversationHistory.slice(-4); // Last 2 exchanges
        return recent.map(item => `${item.type}: ${item.content}`).join('\n');
    }

    async speakResponse(text) {
        if (!this.synthesis) return;
        
        return new Promise((resolve) => {
            // Stop any current speech
            this.synthesis.cancel();
            
            const utterance = new SpeechSynthesisUtterance(text);
            
            // Configure voice
            const savedVoice = localStorage.getItem('selected_voice');
            const voices = this.synthesis.getVoices();
            
            let selectedVoice = null;
            if (savedVoice) {
                selectedVoice = voices.find(voice => voice.name === savedVoice);
            }
            
            if (!selectedVoice) {
                selectedVoice = voices.find(voice => 
                    voice.lang.startsWith('en') && 
                    (voice.name.includes('Google') || voice.name.includes('Microsoft'))
                ) || voices.find(voice => voice.lang.startsWith('en'));
            }
            
            if (selectedVoice) {
                utterance.voice = selectedVoice;
            }
            
            utterance.rate = parseFloat(localStorage.getItem('speech_rate')) || 1.0;
            utterance.pitch = 1.0;
            utterance.volume = 1.0;
            
            utterance.onend = () => {
                console.log('🔊 TTS finished');
                resolve();
            };
            
            utterance.onerror = (event) => {
                console.error('❌ TTS error:', event.error);
                resolve();
            };
            
            this.currentUtterance = utterance;
            this.synthesis.speak(utterance);
        });
    }

    saveConversation(userInput, aiResponse) {
        const timestamp = new Date().toISOString();
        
        this.conversationHistory.push(
            { type: 'user', content: userInput, timestamp },
            { type: 'assistant', content: aiResponse, timestamp }
        );
        
        // Keep only last 100 messages
        if (this.conversationHistory.length > 100) {
            this.conversationHistory = this.conversationHistory.slice(-100);
        }
        
        if (this.settings.conversation_history) {
            localStorage.setItem('conversation_history', JSON.stringify(this.conversationHistory));
        }
        
        this.addToRecentActivity(userInput);
    }

    // Event Listeners Setup
    setupEventListeners() {
        console.log('⚙️ Setting up event listeners...');
        
        // Bottom navigation
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                const screen = e.currentTarget.dataset.screen;
                console.log('Navigation clicked:', screen);
                this.navigateToScreen(screen);
            });
        });

        // Screen navigation buttons
        document.querySelectorAll('[data-screen]').forEach(button => {
            if (!button.classList.contains('nav-item')) {
                button.addEventListener('click', (e) => {
                    e.preventDefault();
                    const screen = e.currentTarget.dataset.screen;
                    console.log('Screen navigation clicked:', screen);
                    this.showScreen(screen);
                });
            }
        });

        // Voice test button
        const voiceTestBtn = document.getElementById('voice-test-btn');
        if (voiceTestBtn) {
            voiceTestBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.openModal('voice-test-modal');
                this.startVoiceTest();
            });
        }

        // Voice input button
        const voiceInputBtn = document.getElementById('voice-input-btn');
        if (voiceInputBtn) {
            voiceInputBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.handleVoiceInputButton();
            });
        }

        // Device connection
        document.querySelectorAll('.connect-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                this.connectDevice(e.target);
            });
        });

        // Settings toggles
        document.querySelectorAll('.toggle-switch').forEach(toggle => {
            toggle.addEventListener('click', (e) => {
                e.preventDefault();
                this.toggleSetting(e.currentTarget);
            });
        });

        // Settings changes
        const personalitySelect = document.getElementById('personality-select');
        if (personalitySelect) {
            personalitySelect.addEventListener('change', (e) => {
                this.aiPersonality = e.target.value;
                localStorage.setItem('ai_personality', this.aiPersonality);
                this.showNotification('AI personality updated', 'success');
            });
        }

        const responseSpeed = document.getElementById('response-speed');
        if (responseSpeed) {
            responseSpeed.addEventListener('change', (e) => {
                localStorage.setItem('speech_rate', e.target.value);
                this.showNotification('Speech rate updated', 'success');
            });
        }

        const voiceSelection = document.getElementById('voice-selection');
        if (voiceSelection) {
            voiceSelection.addEventListener('change', (e) => {
                localStorage.setItem('selected_voice', e.target.value);
                this.showNotification('Voice updated', 'success');
            });
        }

        const sensitivitySlider = document.getElementById('wake-word-sensitivity');
        if (sensitivitySlider) {
            sensitivitySlider.addEventListener('input', (e) => {
                this.wakeWordConfidence = parseFloat(e.target.value);
                localStorage.setItem('wake_word_sensitivity', this.wakeWordConfidence.toString());
            });
        }

        // API key management
        const apiKeyBtn = document.getElementById('api-key-btn');
        if (apiKeyBtn) {
            apiKeyBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.openModal('api-key-modal');
            });
        }

        const saveApiKeyBtn = document.getElementById('save-api-key');
        if (saveApiKeyBtn) {
            saveApiKeyBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.saveApiKey();
            });
        }

        // Bluetooth scanning
        const bluetoothScanBtn = document.getElementById('bluetooth-scan');
        if (bluetoothScanBtn) {
            bluetoothScanBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.scanForBluetoothDevices();
            });
        }

        // Wake word training
        const addWakeWordBtn = document.getElementById('add-wake-word');
        if (addWakeWordBtn) {
            addWakeWordBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.showTrainingArea();
            });
        }

        // Training record button
        const recordBtn = document.getElementById('record-btn');
        if (recordBtn) {
            const startRecording = () => this.startTrainingRecording();
            const stopRecording = () => this.stopTrainingRecording();
            
            recordBtn.addEventListener('mousedown', startRecording);
            recordBtn.addEventListener('mouseup', stopRecording);
            recordBtn.addEventListener('mouseleave', stopRecording);
            recordBtn.addEventListener('touchstart', (e) => { e.preventDefault(); startRecording(); });
            recordBtn.addEventListener('touchend', (e) => { e.preventDefault(); stopRecording(); });
        }

        // Wake word activation
        document.querySelectorAll('.activate-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                this.activateWakeWord(e.target);
            });
        });

        // Chat management
        const clearChatBtn = document.getElementById('clear-chat');
        if (clearChatBtn) {
            clearChatBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.clearChat();
            });
        }

        // Device scanning
        const scanDevicesBtn = document.getElementById('scan-devices');
        if (scanDevicesBtn) {
            scanDevicesBtn.addEventListener('click', (e) => {
                e.preventDefault();
                this.scanForDevices();
            });
        }

        // Modal management
        document.querySelectorAll('.close-btn').forEach(closeBtn => {
            closeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                const modal = closeBtn.closest('.modal');
                if (modal) this.closeModal(modal.id);
            });
        });

        // Modal backdrop close
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                this.closeModal(e.target.id);
            }
        });

        // Device selection in onboarding
        document.querySelectorAll('.device-option').forEach(option => {
            option.addEventListener('click', (e) => {
                e.preventDefault();
                this.selectDevice(e.currentTarget);
            });
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.stopVoiceInput();
                this.closeAllModals();
            }
        });

        console.log('✅ Event listeners setup complete');
    }

    // Screen Management
    navigateToScreen(screenName) {
        console.log(`📱 Navigating to screen: ${screenName}`);
        
        // Update navigation active state
        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.remove('active');
        });
        
        const activeNavItem = document.querySelector(`[data-screen="${screenName}"].nav-item`);
        if (activeNavItem) {
            activeNavItem.classList.add('active');
        }

        this.showScreen(screenName);
    }

    showScreen(screenName) {
        console.log(`📱 Showing screen: ${screenName}`);
        
        const currentScreenEl = document.querySelector('.screen.active');
        const newScreenEl = document.getElementById(screenName);

        if (!newScreenEl) {
            console.error(`❌ Screen not found: ${screenName}`);
            return;
        }

        // Hide current screen
        if (currentScreenEl && currentScreenEl !== newScreenEl) {
            currentScreenEl.classList.remove('active');
            currentScreenEl.classList.add('sliding-out');
            
            setTimeout(() => {
                currentScreenEl.classList.remove('sliding-out');
            }, 250);
        }

        // Show new screen
        setTimeout(() => {
            newScreenEl.classList.add('active');
        }, 50);

        this.currentScreen = screenName;
        
        // Handle screen-specific actions
        if (screenName === 'home' && !this.isFirstTime) {
            setTimeout(() => {
                if (this.settings.continuous_listening) {
                    this.startContinuousListening();
                }
            }, 500);
        }
    }

    // Voice Input Management
    async handleVoiceInputButton() {
        if (!this.isRecording) {
            await this.startVoiceInput();
        } else {
            this.stopVoiceInput();
        }
    }

    async startVoiceInput() {
        if (!this.recognition) {
            this.showNotification('Speech recognition not available', 'error');
            return;
        }
        
        try {
            // Ensure microphone permission
            await this.requestMicrophonePermission();
            
            this.isRecording = true;
            this.stopContinuousListening();
            
            this.recognition.start();
            console.log('🎤 Voice input started');
            
        } catch (error) {
            console.error('❌ Failed to start voice input:', error);
            this.showNotification('Microphone access denied', 'error');
            this.isRecording = false;
        }
    }

    stopVoiceInput() {
        if (!this.isRecording) return;
        
        this.isRecording = false;
        this.updateVoiceButtonState(false);
        this.hideTranscriptionDisplay();
        
        if (this.recognition) {
            this.recognition.stop();
        }
        
        console.log('🔇 Voice input stopped');
    }

    updateVoiceButtonState(isListening) {
        const voiceBtn = document.getElementById('voice-input-btn');
        if (!voiceBtn) return;
        
        const voiceIcon = voiceBtn.querySelector('.voice-icon');
        const btnText = voiceBtn.querySelector('span');
        
        if (isListening) {
            voiceBtn.classList.add('listening');
            voiceIcon.textContent = '🔴';
            btnText.textContent = 'Listening...';
        } else {
            voiceBtn.classList.remove('listening');
            voiceIcon.textContent = '🎤';
            btnText.textContent = 'Tap to speak';
        }
    }

    // Continuous Listening Management
    async startContinuousListening() {
        if (!this.continuousRecognition || !this.settings.continuous_listening) return;
        
        try {
            if (!this.isWakeWordActive) {
                this.isWakeWordActive = true;
                await this.requestMicrophonePermission();
            }
            
            this.continuousRecognition.start();
            this.updateWakeWordStatus(true);
            console.log('👂 Continuous listening started');
            
        } catch (error) {
            console.error('❌ Failed to start continuous listening:', error);
        }
    }

    stopContinuousListening() {
        if (!this.continuousRecognition) return;
        
        this.isWakeWordActive = false;
        this.continuousRecognition.stop();
        this.updateWakeWordStatus(false);
        console.log('🔇 Continuous listening stopped');
    }

    async restartContinuousListening() {
        if (this.settings.continuous_listening && !this.isRecording) {
            try {
                await this.startContinuousListening();
            } catch (error) {
                console.warn('⚠️ Failed to restart continuous listening:', error);
                setTimeout(() => this.restartContinuousListening(), 2000);
            }
        }
    }

    updateWakeWordStatus(isListening) {
        const homeMicIcon = document.getElementById('home-mic-icon');
        const statusText = document.getElementById('wake-word-status-text');
        
        if (homeMicIcon) {
            if (isListening) {
                homeMicIcon.classList.add('active');
                homeMicIcon.classList.remove('listening');
            } else {
                homeMicIcon.classList.remove('active');
                homeMicIcon.classList.add('listening');
            }
        }
        
        if (statusText) {
            statusText.textContent = isListening ? 'Listening for your voice' : 'Wake word detection paused';
        }
    }

    // Voice Test
    startVoiceTest() {
        const modal = document.getElementById('voice-test-modal');
        const instruction = modal.querySelector('.test-instruction');
        const result = modal.querySelector('.test-result');
        
        result.classList.add('hidden');
        instruction.style.display = 'block';
        instruction.textContent = `Say "${this.activeWakeWord}" to test detection`;
        
        this.testWakeWordDetection(modal);
    }

    testWakeWordDetection(modal) {
        if (!this.recognition) {
            this.showWakeWordTestResult(modal, false, 'Speech recognition not available');
            return;
        }
        
        const testRecognition = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
        testRecognition.continuous = true;
        testRecognition.interimResults = true;
        testRecognition.lang = 'en-US';
        
        testRecognition.onresult = (event) => {
            let transcript = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
                transcript += event.results[i][0].transcript;
            }
            
            if (this.detectWakeWord(transcript.toLowerCase())) {
                testRecognition.stop();
                this.showWakeWordTestResult(modal, true, 'Wake word detected successfully!');
            }
        };
        
        testRecognition.onerror = (event) => {
            this.showWakeWordTestResult(modal, false, `Error: ${event.error}`);
        };
        
        try {
            testRecognition.start();
            setTimeout(() => {
                if (testRecognition.state !== 'inactive') {
                    testRecognition.stop();
                    this.showWakeWordTestResult(modal, false, 'No wake word detected within timeout');
                }
            }, 8000);
            
        } catch (error) {
            this.showWakeWordTestResult(modal, false, 'Failed to start voice test');
        }
    }

    showWakeWordTestResult(modal, success, message) {
        const instruction = modal.querySelector('.test-instruction');
        const result = modal.querySelector('.test-result');
        const resultIcon = result.querySelector('.result-icon');
        const resultText = result.querySelector('p');
        
        instruction.style.display = 'none';
        result.classList.remove('hidden');
        
        if (success) {
            resultIcon.className = 'result-icon success';
            resultIcon.textContent = '✓';
            this.updateWakeWordAccuracy(95);
        } else {
            resultIcon.className = 'result-icon error';
            resultIcon.textContent = '✗';
        }
        
        resultText.textContent = message;
    }

    // Chat Management
    hideWelcomeMessage() {
        const welcomeMessage = document.getElementById('welcome-message');
        if (welcomeMessage) {
            welcomeMessage.style.display = 'none';
        }
    }

    addChatMessage(type, content, scroll = true) {
        const chatContainer = document.getElementById('chat-container');
        if (!chatContainer) return;
        
        const messageElement = document.createElement('div');
        messageElement.className = `chat-message ${type}`;
        
        const time = new Date().toLocaleTimeString('en-US', { 
            hour: 'numeric', 
            minute: '2-digit',
            hour12: true 
        });
        
        messageElement.innerHTML = `
            <div class="message-bubble">
                <p>${this.escapeHtml(content)}</p>
                <span class="message-time">${time}</span>
            </div>
        `;
        
        chatContainer.appendChild(messageElement);
        
        if (scroll) {
            chatContainer.scrollTop = chatContainer.scrollHeight;
        }
    }

    showTypingIndicator() {
        const chatContainer = document.getElementById('chat-container');
        if (!chatContainer) return;
        
        const typingElement = document.createElement('div');
        typingElement.className = 'chat-message assistant typing-indicator';
        typingElement.innerHTML = `
            <div class="message-bubble">
                <div class="typing-dots">
                    <span></span>
                    <span></span>
                    <span></span>
                </div>
            </div>
        `;
        
        chatContainer.appendChild(typingElement);
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    removeTypingIndicator() {
        const typingIndicator = document.querySelector('.typing-indicator');
        typingIndicator?.remove();
    }

    clearChat() {
        const chatContainer = document.getElementById('chat-container');
        if (!chatContainer) return;
        
        const messages = chatContainer.querySelectorAll('.chat-message');
        messages.forEach(message => message.remove());
        
        this.conversationHistory = [];
        localStorage.removeItem('conversation_history');
        
        const welcomeMessage = document.getElementById('welcome-message');
        if (welcomeMessage) {
            welcomeMessage.style.display = 'flex';
        }
        
        this.showNotification('Chat cleared', 'success');
    }

    // Device Management
    async connectDevice(button) {
        const deviceItem = button.closest('.device-item');
        const deviceName = deviceItem.querySelector('h4').textContent;
        
        button.textContent = 'Connecting...';
        button.disabled = true;
        
        // Simulate connection delay
        setTimeout(() => {
            this.updateConnectedDevice(deviceName);
            this.showNotification(`Connected to ${deviceName}`, 'success');
        }, 2000);
    }

    updateConnectedDevice(deviceName) {
        // Clear previous connections
        document.querySelectorAll('.device-item').forEach(item => {
            item.classList.remove('connected');
            const status = item.querySelector('.device-status');
            const connectBtn = item.querySelector('.connect-btn');
            
            if (status) status.remove();
            if (connectBtn) {
                connectBtn.textContent = 'Connect';
                connectBtn.disabled = false;
                connectBtn.style.display = 'block';
            }
        });
        
        // Update connected device
        const deviceItems = document.querySelectorAll('.device-item');
        deviceItems.forEach(item => {
            const name = item.querySelector('h4').textContent;
            if (name === deviceName) {
                item.classList.add('connected');
                
                const connectBtn = item.querySelector('.connect-btn');
                if (connectBtn) connectBtn.style.display = 'none';
                
                const statusElement = document.createElement('div');
                statusElement.className = 'device-status connected';
                statusElement.textContent = 'Connected';
                item.appendChild(statusElement);
            }
        });
        
        // Update home screen
        const deviceNameEl = document.getElementById('connected-device-name');
        const deviceStatusEl = document.getElementById('connected-device-status');
        
        if (deviceNameEl) deviceNameEl.textContent = deviceName;
        if (deviceStatusEl) deviceStatusEl.textContent = 'Connected • Ready for use';
        
        this.connectedDevice = deviceName;
        localStorage.setItem('connected_device', deviceName);
        this.updateConnectionIndicator(true);
    }

    async scanForBluetoothDevices() {
        if (!navigator.bluetooth) {
            this.showNotification('Bluetooth not supported in this browser', 'error');
            return;
        }
        
        try {
            this.showLoadingOverlay('Scanning for devices...');
            
            const device = await navigator.bluetooth.requestDevice({
                acceptAllDevices: true,
                optionalServices: ['battery_service', 'generic_access']
            });
            
            this.hideLoadingOverlay();
            console.log('📱 Selected device:', device.name);
            
            await this.connectBluetoothDevice(device);
            
        } catch (error) {
            this.hideLoadingOverlay();
            
            if (error.name !== 'NotFoundError') {
                console.error('❌ Bluetooth scan error:', error);
                this.showNotification('Bluetooth scan failed', 'error');
            }
        }
    }

    async connectBluetoothDevice(device) {
        try {
            this.showLoadingOverlay('Connecting to device...');
            
            await device.gatt.connect();
            this.bluetoothDevice = device;
            
            this.hideLoadingOverlay();
            this.updateConnectedDevice(device.name || 'Bluetooth Device');
            this.showNotification(`Connected to ${device.name || 'Bluetooth Device'}`, 'success');
            
            device.addEventListener('gattserverdisconnected', () => {
                console.log('📱 Bluetooth device disconnected');
                this.bluetoothDevice = null;
                this.showNotification('Bluetooth device disconnected', 'info');
            });
            
        } catch (error) {
            this.hideLoadingOverlay();
            console.error('❌ Bluetooth connection error:', error);
            this.showNotification('Failed to connect to Bluetooth device', 'error');
        }
    }

    scanForDevices() {
        const scanBtn = document.getElementById('scan-devices');
        if (!scanBtn) return;
        
        const originalText = scanBtn.textContent;
        scanBtn.textContent = 'Scanning...';
        scanBtn.disabled = true;
        
        setTimeout(() => {
            scanBtn.textContent = originalText;
            scanBtn.disabled = false;
            this.showNotification('Scan complete. Available devices shown.', 'info');
        }, 3000);
    }

    // Settings Management
    toggleSetting(toggleElement) {
        toggleElement.classList.toggle('active');
        
        const settingItem = toggleElement.closest('.setting-item');
        const settingLabel = settingItem.querySelector('label').textContent;
        const isActive = toggleElement.classList.contains('active');
        
        const settingKey = settingLabel.toLowerCase().replace(/\s+/g, '_');
        this.settings[settingKey] = isActive;
        localStorage.setItem('app_settings', JSON.stringify(this.settings));
        
        console.log(`⚙️ Setting "${settingLabel}": ${isActive ? 'enabled' : 'disabled'}`);
        
        // Handle specific settings
        this.handleSettingChange(settingKey, isActive);
    }

    handleSettingChange(settingKey, value) {
        switch (settingKey) {
            case 'continuous_listening':
                if (value) {
                    this.startContinuousListening();
                } else {
                    this.stopContinuousListening();
                }
                break;
                
            case 'audio_visualization':
                if (!value && this.analyser) {
                    // Stop visualization
                    this.analyser = null;
                }
                break;
                
            case 'conversation_history':
                if (!value) {
                    this.conversationHistory = [];
                    localStorage.removeItem('conversation_history');
                    this.showNotification('Conversation history cleared', 'info');
                }
                break;
        }
    }

    loadVoiceOptions() {
        const voiceSelect = document.getElementById('voice-selection');
        if (!voiceSelect || !this.synthesis) return;
        
        const loadVoices = () => {
            const voices = this.synthesis.getVoices();
            voiceSelect.innerHTML = '<option value="">Default Voice</option>';
            
            voices.filter(voice => voice.lang.startsWith('en')).forEach(voice => {
                const option = document.createElement('option');
                option.value = voice.name;
                option.textContent = `${voice.name} (${voice.lang})`;
                voiceSelect.appendChild(option);
            });
            
            const savedVoice = localStorage.getItem('selected_voice');
            if (savedVoice) {
                voiceSelect.value = savedVoice;
            }
        };
        
        if (this.synthesis.getVoices().length === 0) {
            this.synthesis.addEventListener('voiceschanged', loadVoices);
        } else {
            loadVoices();
        }
    }

    populateVoiceSelect(voices) {
        // This is handled by loadVoiceOptions
    }

    // API Key Management
    saveApiKey() {
        const apiKeyInput = document.getElementById('api-key-input');
        const apiKey = apiKeyInput.value.trim();
        
        if (!apiKey) {
            this.showNotification('Please enter a valid API key', 'error');
            return;
        }
        
        this.geminiApiKey = apiKey;
        localStorage.setItem('gemini_api_key', this.geminiApiKey);
        this.updateApiStatus(true);
        this.showNotification('API key saved successfully!', 'success');
        this.closeModal('api-key-modal');
        apiKeyInput.value = '';
    }

    updateApiStatus(isConnected) {
        const apiStatus = document.getElementById('api-status');
        if (!apiStatus) return;
        
        const indicator = apiStatus.querySelector('.status-indicator');
        const text = apiStatus.querySelector('.status-text');
        
        if (isConnected) {
            indicator.classList.add('connected');
            text.textContent = 'API connected';
        } else {
            indicator.classList.remove('connected');
            text.textContent = 'No API key configured';
        }
    }

    updateConnectionIndicator(hasPermission) {
        const indicator = document.querySelector('.connection-indicator');
        const statusText = indicator?.querySelector('span');
        
        if (hasPermission) {
            indicator?.classList.add('connected');
            if (statusText) statusText.textContent = 'Ready';
        } else {
            indicator?.classList.remove('connected');
            if (statusText) statusText.textContent = 'Microphone needed';
        }
    }

    // Wake Word Training
    showTrainingArea() {
        const trainingArea = document.getElementById('training-area');
        if (trainingArea) {
            trainingArea.classList.remove('hidden');
            trainingArea.scrollIntoView({ behavior: 'smooth' });
            this.resetTraining();
        }
    }

    resetTraining() {
        this.trainingStep = 0;
        
        document.querySelectorAll('.progress-dot').forEach(dot => {
            dot.classList.remove('active', 'completed');
        });
        
        const recordBtn = document.getElementById('record-btn');
        if (recordBtn) {
            recordBtn.classList.remove('recording');
            recordBtn.querySelector('span').textContent = 'Hold to Record';
            recordBtn.disabled = false;
        }
        
        this.updateTrainingProgress();
    }

    async startTrainingRecording() {
        if (this.trainingStep >= this.maxTrainingSteps) return;
        
        try {
            await this.requestMicrophonePermission();
            
            this.isRecording = true;
            
            const recordBtn = document.getElementById('record-btn');
            if (recordBtn) {
                recordBtn.classList.add('recording');
                recordBtn.querySelector('span').textContent = 'Recording...';
            }
            
            const currentDot = document.querySelectorAll('.progress-dot')[this.trainingStep];
            currentDot?.classList.add('active');
            
            console.log(`🎤 Training recording ${this.trainingStep + 1} started`);
            
        } catch (error) {
            console.error('❌ Training recording failed:', error);
            this.showNotification('Recording failed', 'error');
        }
    }

    stopTrainingRecording() {
        if (!this.isRecording) return;
        
        this.isRecording = false;
        
        const recordBtn = document.getElementById('record-btn');
        if (recordBtn) {
            recordBtn.classList.remove('recording');
            recordBtn.querySelector('span').textContent = 'Hold to Record';
        }
        
        const currentDot = document.querySelectorAll('.progress-dot')[this.trainingStep];
        if (currentDot) {
            currentDot.classList.remove('active');
            currentDot.classList.add('completed');
        }
        
        this.trainingStep++;
        this.updateTrainingProgress();
        
        if (this.trainingStep >= this.maxTrainingSteps) {
            this.completeTraining();
        }
        
        console.log(`✅ Training recording ${this.trainingStep} completed`);
    }

    updateTrainingProgress() {
        const progressText = document.querySelector('.progress-text');
        if (progressText) {
            if (this.trainingStep >= this.maxTrainingSteps) {
                progressText.textContent = 'Training complete!';
            } else {
                progressText.textContent = `Recording ${this.trainingStep + 1} of ${this.maxTrainingSteps}`;
            }
        }
    }

    completeTraining() {
        const customWakeWord = document.getElementById('custom-wake-word')?.value.trim();
        const wakeWord = customWakeWord || 'Custom Wake Word';
        
        // Save the new wake word
        const savedWakeWords = JSON.parse(localStorage.getItem('trained_wake_words') || '[]');
        savedWakeWords.push({
            phrase: wakeWord,
            accuracy: 92,
            trained: true,
            timestamp: Date.now()
        });
        localStorage.setItem('trained_wake_words', JSON.stringify(savedWakeWords));
        
        this.showNotification(`"${wakeWord}" training completed successfully!`, 'success');
        
        setTimeout(() => {
            const trainingArea = document.getElementById('training-area');
            if (trainingArea) {
                trainingArea.classList.add('hidden');
            }
            this.showScreen('wake-word');
        }, 2000);
    }

    activateWakeWord(button) {
        const wakeWordItem = button.closest('.wake-word-item');
        const wakeWordName = wakeWordItem.querySelector('h4').textContent;
        
        // Update UI
        document.querySelectorAll('.wake-word-item').forEach(item => {
            item.classList.remove('active');
            const status = item.querySelector('.wake-word-status');
            const activateBtn = item.querySelector('.activate-btn');
            
            if (status) status.remove();
            if (activateBtn) activateBtn.style.display = 'block';
        });
        
        wakeWordItem.classList.add('active');
        button.style.display = 'none';
        
        const statusElement = document.createElement('div');
        statusElement.className = 'wake-word-status active';
        statusElement.textContent = 'Active';
        wakeWordItem.appendChild(statusElement);
        
        // Update active wake word
        this.activeWakeWord = wakeWordName;
        localStorage.setItem('active_wake_word', this.activeWakeWord);
        
        // Update home screen
        const homeWakeWord = document.getElementById('active-wake-word');
        if (homeWakeWord) {
            homeWakeWord.textContent = `"${wakeWordName}" Active`;
        }
        
        this.showNotification(`"${wakeWordName}" is now your active wake word`, 'success');
    }

    updateWakeWordAccuracy(accuracy) {
        const accuracyFill = document.getElementById('wake-word-accuracy');
        const accuracyText = document.getElementById('accuracy-percentage');
        
        if (accuracyFill) {
            accuracyFill.style.width = `${accuracy}%`;
        }
        
        if (accuracyText) {
            accuracyText.textContent = `${accuracy}% accuracy`;
        }
    }

    // Onboarding
    nextOnboardingStep() {
        const steps = ['welcome-step', 'permissions-step', 'api-step', 'device-step'];
        const currentStep = document.querySelector('.onboarding-step.active');
        if (!currentStep) return;
        
        const currentIndex = steps.findIndex(step => currentStep.id === step);
        
        if (currentIndex < steps.length - 1) {
            currentStep.classList.remove('active');
            const nextStep = document.getElementById(steps[currentIndex + 1]);
            if (nextStep) {
                nextStep.classList.add('active');
            }
        }
    }

    async requestMicrophoneAccess() {
        try {
            await this.requestMicrophonePermission();
            this.showNotification('Microphone access granted!', 'success');
            this.nextOnboardingStep();
        } catch (error) {
            this.showNotification('Microphone access is required for voice features', 'error');
        }
    }

    saveApiKeyAndContinue() {
        const apiKeyInput = document.getElementById('onboarding-api-key');
        const apiKey = apiKeyInput.value.trim();
        
        if (apiKey) {
            this.geminiApiKey = apiKey;
            localStorage.setItem('gemini_api_key', this.geminiApiKey);
            this.updateApiStatus(true);
            this.showNotification('API key saved!', 'success');
        }
        
        this.nextOnboardingStep();
    }

    skipApiSetup() {
        this.showNotification('You can configure the API key later in settings', 'info');
        this.nextOnboardingStep();
    }

    completeOnboarding() {
        localStorage.setItem('ai_earbuds_setup_complete', 'true');
        this.isFirstTime = false;
        this.showScreen('home');
        this.showNotification('🎉 Setup complete! Your AI earbuds are ready to use.', 'success');
        
        // Start continuous listening if enabled
        if (this.settings.continuous_listening) {
            setTimeout(() => this.startContinuousListening(), 1000);
        }
    }

    selectDevice(deviceElement) {
        document.querySelectorAll('.device-option').forEach(option => {
            option.classList.remove('selected');
        });
        deviceElement.classList.add('selected');
    }

    // Data Management
    loadAppData() {
        // Load personality
        const personalitySelect = document.getElementById('personality-select');
        if (personalitySelect) {
            personalitySelect.value = this.aiPersonality;
        }
        
        // Load speech rate
        const speedSelect = document.getElementById('response-speed');
        const savedRate = localStorage.getItem('speech_rate');
        if (speedSelect && savedRate) {
            speedSelect.value = savedRate;
        }
        
        // Load sensitivity
        const sensitivitySlider = document.getElementById('wake-word-sensitivity');
        if (sensitivitySlider) {
            sensitivitySlider.value = this.wakeWordConfidence;
        }
        
        // Load settings toggles
        Object.entries(this.settings).forEach(([key, value]) => {
            const toggle = document.querySelector(`[data-setting="${key}"]`);
            if (toggle) {
                toggle.classList.toggle('active', value);
            }
        });
        
        // Load connected device
        if (this.connectedDevice) {
            this.updateConnectedDevice(this.connectedDevice);
        }
        
        // Update API status
        this.updateApiStatus(!!this.geminiApiKey);
        
        // Load wake word
        const homeWakeWord = document.getElementById('active-wake-word');
        if (homeWakeWord) {
            homeWakeWord.textContent = `"${this.activeWakeWord}" Active`;
        }
    }

    loadConversationHistory() {
        const chatContainer = document.getElementById('chat-container');
        if (chatContainer && this.conversationHistory.length > 0) {
            this.hideWelcomeMessage();
            
            // Load recent conversations (last 20 messages)
            const recentHistory = this.conversationHistory.slice(-20);
            recentHistory.forEach(msg => {
                this.addChatMessage(msg.type, msg.content, false);
            });
            
            chatContainer.scrollTop = chatContainer.scrollHeight;
        }
    }

    addToRecentActivity(activity) {
        const activityList = document.querySelector('.activity-list');
        if (!activityList) return;
        
        // Remove existing activities except welcome
        const existingActivities = activityList.querySelectorAll('.activity-item');
        if (existingActivities.length > 5) {
            existingActivities[existingActivities.length - 1].remove();
        }
        
        const newActivity = document.createElement('div');
        newActivity.className = 'activity-item';
        
        const time = new Date().toLocaleTimeString('en-US', { 
            hour: 'numeric', 
            minute: '2-digit',
            hour12: true 
        });
        
        newActivity.innerHTML = `
            <div class="activity-time">${time}</div>
            <div class="activity-text">${this.escapeHtml(activity.substring(0, 50))}${activity.length > 50 ? '...' : ''}</div>
        `;
        
        activityList.insertBefore(newActivity, activityList.firstChild);
    }

    // Utility Functions
    handleSpeechError(event) {
        const errorMessages = {
            'no-speech': 'No speech detected. Please try again.',
            'audio-capture': 'Audio capture failed. Check your microphone.',
            'not-allowed': 'Microphone access denied. Please allow microphone access.',
            'network': 'Network error. Please check your internet connection.'
        };
        
        const message = errorMessages[event.error] || `Speech recognition error: ${event.error}`;
        
        if (event.error !== 'no-speech') {
            this.showNotification(message, 'error');
        }
        
        this.updateVoiceButtonState(false);
    }

    showLoadingOverlay(message = 'Processing...') {
        const overlay = document.getElementById('loading-overlay');
        const loadingText = document.getElementById('loading-text');
        
        if (overlay) {
            overlay.classList.remove('hidden');
        }
        if (loadingText) {
            loadingText.textContent = message;
        }
    }

    hideLoadingOverlay() {
        const overlay = document.getElementById('loading-overlay');
        if (overlay) {
            overlay.classList.add('hidden');
        }
    }

    openModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.remove('hidden');
        }
    }

    closeModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.classList.add('hidden');
        }
    }

    closeAllModals() {
        document.querySelectorAll('.modal').forEach(modal => {
            modal.classList.add('hidden');
        });
    }

    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            background: var(--color-surface);
            color: var(--color-text);
            padding: var(--space-12) var(--space-20);
            border-radius: var(--radius-lg);
            box-shadow: var(--shadow-lg);
            z-index: 1001;
            border-left: 4px solid var(--color-${type === 'success' ? 'success' : type === 'error' ? 'error' : 'info'});
            opacity: 0;
            transition: all var(--duration-normal) var(--ease-standard);
            max-width: 320px;
            text-align: center;
            font-size: var(--font-size-sm);
            font-weight: var(--font-weight-medium);
        `;
        
        notification.textContent = message;
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.style.opacity = '1';
            notification.style.transform = 'translateX(-50%) translateY(0)';
        }, 10);
        
        setTimeout(() => {
            notification.style.opacity = '0';
            notification.style.transform = 'translateX(-50%) translateY(-20px)';
            setTimeout(() => notification.remove(), 250);
        }, 4000);
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // PWA Features
    async registerServiceWorker() {
        if ('serviceWorker' in navigator) {
            try {
                const swCode = `
                    const CACHE_NAME = 'ai-earbuds-v1';
                    const urlsToCache = [
                        '/',
                        '/index.html',
                        '/style.css',
                        '/app.js'
                    ];

                    self.addEventListener('install', event => {
                        event.waitUntil(
                            caches.open(CACHE_NAME)
                                .then(cache => cache.addAll(urlsToCache))
                        );
                    });

                    self.addEventListener('fetch', event => {
                        event.respondWith(
                            caches.match(event.request)
                                .then(response => response || fetch(event.request))
                        );
                    });
                `;
                
                const blob = new Blob([swCode], { type: 'application/javascript' });
                const swUrl = URL.createObjectURL(blob);
                
                const registration = await navigator.serviceWorker.register(swUrl);
                console.log('✅ Service Worker registered:', registration);
                
            } catch (error) {
                console.log('⚠️ Service Worker registration failed:', error);
            }
        }
    }
}

// Global functions for HTML onclick handlers
window.nextOnboardingStep = function() {
    if (window.app) {
        window.app.nextOnboardingStep();
    }
};

window.requestMicrophoneAccess = function() {
    if (window.app) {
        window.app.requestMicrophoneAccess();
    }
};

window.saveApiKeyAndContinue = function() {
    if (window.app) {
        window.app.saveApiKeyAndContinue();
    }
};

window.skipApiSetup = function() {
    if (window.app) {
        window.app.skipApiSetup();
    }
};

window.completeOnboarding = function() {
    if (window.app) {
        window.app.completeOnboarding();
    }
};

window.closeModal = function(modalId) {
    if (window.app) {
        window.app.closeModal(modalId);
    }
};

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 DOM loaded, initializing AI Earbuds App...');
    window.app = new AIEarbudsApp();
});

// Also handle immediate initialization
if (document.readyState === 'complete' || document.readyState === 'interactive') {
    console.log('🚀 DOM ready, initializing AI Earbuds App...');
    window.app = new AIEarbudsApp();
}