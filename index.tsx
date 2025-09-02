import React, { useState, useCallback, useRef, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { GoogleGenAI, Modality } from "@google/genai";

const App = () => {
    const [playerImage, setPlayerImage] = useState<{ file: File, preview: string } | null>(null);
    const [jerseyImage, setJerseyImage] = useState<{ file: File, preview: string } | null>(null);
    const [generatedImage, setGeneratedImage] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [isEditing, setIsEditing] = useState<boolean>(false);
    const [chatHistory, setChatHistory] = useState<{ role: 'user' | 'model', text: string }[]>([]);
    const [chatInput, setChatInput] = useState<string>('');
    const chatHistoryRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (chatHistoryRef.current) {
            chatHistoryRef.current.scrollTop = chatHistoryRef.current.scrollHeight;
        }
    }, [chatHistory]);


    const fileToGenerativePart = async (file: File) => {
        const base64EncodedDataPromise = new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
            reader.readAsDataURL(file);
        });
        return {
            inlineData: { data: await base64EncodedDataPromise, mimeType: file.type },
        };
    }

    const handleGenerate = async () => {
        if (!playerImage || !jerseyImage) {
            setError("Por favor, carregue as duas imagens.");
            return;
        }

        setIsLoading(true);
        setError(null);
        setGeneratedImage(null);
        setIsEditing(false);
        setChatHistory([]);


        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            
            const playerImagePart = await fileToGenerativePart(playerImage.file);
            const jerseyImagePart = await fileToGenerativePart(jerseyImage.file);
            
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image-preview',
                contents: {
                    parts: [
                        playerImagePart,
                        jerseyImagePart,
                        { text: 'Coloque a camisa da segunda imagem no jogador da primeira imagem. Mantenha o rosto e o corpo do jogador da primeira imagem, mas remova o fundo original e torne-o transparente. O formato de saída deve ser PNG.' },
                    ],
                },
                config: {
                    responseModalities: [Modality.IMAGE, Modality.TEXT],
                },
            });

            let imageFound = false;
            for (const part of response.candidates[0].content.parts) {
                if (part.inlineData) {
                    const base64ImageBytes: string = part.inlineData.data;
                    const imageUrl = `data:${part.inlineData.mimeType};base64,${base64ImageBytes}`;
                    setGeneratedImage(imageUrl);
                    imageFound = true;
                    break; 
                }
            }

            if (!imageFound) {
                setError("Não foi possível gerar a imagem. A IA não retornou um resultado de imagem.");
            }

        } catch (e) {
            console.error(e);
            setError("Ocorreu um erro ao gerar a imagem. Tente novamente.");
        } finally {
            setIsLoading(false);
        }
    };
    
    const handleEditSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!chatInput.trim() || !generatedImage) return;

        const userMessage = chatInput.trim();
        setChatHistory(prev => [...prev, { role: 'user', text: userMessage }]);
        setChatInput('');
        setIsLoading(true);
        setError(null);

        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

            const base64ImageData = generatedImage.split(',')[1];
            const mimeType = generatedImage.match(/data:(.*);base64,/)?.[1] || 'image/png';
            const imagePart = {
                inlineData: {
                    data: base64ImageData,
                    mimeType: mimeType,
                },
            };

            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash-image-preview',
                contents: {
                    parts: [
                        imagePart,
                        { text: userMessage },
                    ],
                },
                config: {
                    responseModalities: [Modality.IMAGE, Modality.TEXT],
                },
            });
            
            let imageFound = false;
            let modelResponseText = "Não consegui processar sua solicitação.";

            for (const part of response.candidates[0].content.parts) {
                 if (part.text) {
                    modelResponseText = part.text;
                }
                if (part.inlineData) {
                    const base64ImageBytes: string = part.inlineData.data;
                    const imageUrl = `data:${part.inlineData.mimeType};base64,${base64ImageBytes}`;
                    setGeneratedImage(imageUrl);
                    imageFound = true;
                }
            }
            
            setChatHistory(prev => [...prev, { role: 'model', text: imageFound ? "Pronto! Aqui está a imagem atualizada." : modelResponseText }]);

            if (!imageFound) {
                setError("Não foi possível editar a imagem. A IA não retornou um resultado de imagem.");
            }

        } catch (e) {
            console.error(e);
            setError("Ocorreu um erro ao editar a imagem. Tente novamente.");
            setChatHistory(prev => [...prev, { role: 'model', text: "Ocorreu um erro. Tente novamente." }]);
        } finally {
            setIsLoading(false);
        }
    };

    const ImageUploader = ({
        onImageUpload,
        preview,
        icon,
        text,
    }: {
        onImageUpload: (file: File, preview: string) => void,
        preview: string | null,
        icon: React.ReactNode,
        text: string
    }) => {
        const [isDragging, setIsDragging] = useState(false);

        const handleFileChange = (files: FileList | null) => {
            if (files && files[0]) {
                const file = files[0];
                const previewUrl = URL.createObjectURL(file);
                onImageUpload(file, previewUrl);
            }
        };

        const onDragOver = useCallback((e: React.DragEvent<HTMLLabelElement>) => {
            e.preventDefault();
            setIsDragging(true);
        }, []);

        const onDragLeave = useCallback((e: React.DragEvent<HTMLLabelElement>) => {
            e.preventDefault();
            setIsDragging(false);
        }, []);

        const onDrop = useCallback((e: React.DragEvent<HTMLLabelElement>) => {
            e.preventDefault();
            setIsDragging(false);
            handleFileChange(e.dataTransfer.files);
        }, [onImageUpload]);

        return (
            <label
                className={`image-uploader ${isDragging ? 'dragging' : ''}`}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                aria-label={text}
            >
                <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleFileChange(e.target.files)}
                    style={{ display: 'none' }}
                />
                {preview ? (
                    <img src={preview} alt="Pré-visualização" className="image-preview" />
                ) : (
                    <div className="upload-placeholder">
                        {icon}
                        <p>{text}</p>
                    </div>
                )}
            </label>
        );
    };

    const PlayerIcon = () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
    );
    
    const JerseyIcon = () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"></path></svg>
    );
    
    const SendIcon = () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
    );

    return (
        <main className="container">
            <header>
                <h1>Gerador de Monstrinho</h1>
                <p>Carregue a foto de um jogador e uma camisa para criar uma nova imagem!</p>
            </header>
            
            <div className="upload-area">
                <ImageUploader
                    onImageUpload={(file, preview) => setPlayerImage({ file, preview })}
                    preview={playerImage?.preview ?? null}
                    icon={<PlayerIcon />}
                    text="Clique para carregar ou arraste a imagem original do jogador"
                />
                <ImageUploader
                    onImageUpload={(file, preview) => setJerseyImage({ file, preview })}
                    preview={jerseyImage?.preview ?? null}
                    icon={<JerseyIcon />}
                    text="Clique para carregar ou arraste a imagem da nova camisa"
                />
            </div>

            <button
                onClick={handleGenerate}
                disabled={!playerImage || !jerseyImage || isLoading}
                className="generate-button"
            >
                {isLoading && !isEditing ? 'Gerando...' : 'GERAR MONSTRINHO'}
            </button>

            {error && <p className="error-message">{error}</p>}
            
            {isLoading && (
                 <div className="loading-container">
                    <div className="spinner"></div>
                    <p>A IA está trabalhando... Isso pode levar um momento.</p>
                </div>
            )}

            {generatedImage && (
                <div className="result-container">
                     <h2>{isEditing ? 'Editando Imagem' : 'Resultado:'}</h2>
                    {!isEditing ? (
                        <>
                            <img src={generatedImage} alt="Imagem gerada" className="generated-image" />
                            <div className="result-actions">
                                <button 
                                    onClick={() => setIsEditing(true)} 
                                    className="edit-button"
                                    disabled={isLoading}
                                >
                                    EDITAR IMAGEM
                                </button>
                                <a
                                    href={generatedImage}
                                    download="monstrinho.png"
                                    className="download-button"
                                >
                                    Baixar Imagem
                                </a>
                            </div>
                        </>
                    ) : (
                        <div className="edit-area">
                            <div className="image-display-area">
                                 <div className="generated-image-wrapper">
                                    <img src={generatedImage} alt="Imagem gerada" className="generated-image" />
                                 </div>
                                 <a href={generatedImage} download="monstrinho.png" className="download-button full-width">
                                    Baixar Imagem
                                </a>
                            </div>
                            <div className="chat-container">
                                <div className="chat-history" ref={chatHistoryRef}>
                                    <div className="chat-message model-message">
                                        <p>O que você gostaria de alterar na imagem?</p>
                                    </div>
                                    {chatHistory.map((msg, index) => (
                                        <div key={index} className={`chat-message ${msg.role}-message`}>
                                            <p>{msg.text}</p>
                                        </div>
                                    ))}
                                </div>
                                <form onSubmit={handleEditSubmit} className="chat-form">
                                    <input 
                                        type="text"
                                        value={chatInput}
                                        onChange={(e) => setChatInput(e.target.value)}
                                        placeholder="Adicione um chapéu..."
                                        className="chat-input"
                                        disabled={isLoading}
                                        aria-label="Comando de edição"
                                    />
                                    <button type="submit" className="chat-send-button" disabled={isLoading || !chatInput.trim()} aria-label="Enviar comando">
                                        <SendIcon />
                                    </button>
                                </form>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </main>
    );
};

const root = ReactDOM.createRoot(document.getElementById('root')!);
root.render(<App />);