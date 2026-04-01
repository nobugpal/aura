import React from 'react';

interface GlassProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  hoverEffect?: boolean;
}

export const GlassPanel: React.FC<GlassProps> = ({ children, className = '', onClick, hoverEffect = false }) => (
  <div 
    onClick={onClick}
    className={`glass rounded-2xl p-6 relative overflow-hidden transition-all duration-300 ${hoverEffect ? 'hover:bg-white/5 hover:shadow-[0_0_30px_rgba(176,38,255,0.1)] hover:border-white/20 cursor-pointer' : ''} ${className}`}
  >
    {children}
  </div>
);

export const GlassButton: React.FC<GlassProps & { variant?: 'primary' | 'secondary' | 'danger' }> = ({ children, className = '', onClick, variant = 'primary' }) => {
  let baseStyles = "relative px-4 py-2 rounded-lg font-medium transition-all duration-200 flex items-center justify-center gap-2 backdrop-blur-md border";
  let variantStyles = "";

  if (variant === 'primary') {
    variantStyles = "bg-neon-purple/20 border-neon-purple/50 text-white hover:bg-neon-purple/40 shadow-[0_0_15px_rgba(176,38,255,0.2)]";
  } else if (variant === 'secondary') {
    variantStyles = "bg-white/5 border-white/10 text-gray-300 hover:bg-white/10 hover:text-white";
  }

  return (
    <button onClick={onClick} className={`${baseStyles} ${variantStyles} ${className}`}>
      {children}
    </button>
  );
};

export const GlassInput: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = (props) => (
  <input 
    {...props}
    className={`w-full bg-black/20 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-neon-blue/50 focus:ring-1 focus:ring-neon-blue/50 transition-all ${props.className}`}
  />
);

export const GlassTextArea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = (props) => (
  <textarea 
    {...props}
    className={`w-full bg-black/20 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-neon-blue/50 focus:ring-1 focus:ring-neon-blue/50 transition-all font-sans text-sm leading-relaxed ${props.className}`}
  />
);

export const Badge: React.FC<{ children: React.ReactNode, color?: string }> = ({ children, color = 'bg-gray-800' }) => (
  <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full text-gray-300 border border-white/10 ${color}`}>
    {children}
  </span>
);