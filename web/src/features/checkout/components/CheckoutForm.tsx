import { useId, useState } from 'react';
import { normalizePhone, PHONE_ERROR } from '@/lib/phone';

interface Props {
  nameError: string;
  submittedPhoneError: string;
  submittedConfirmationError: string;
  name: string;
  phone: string;
  phoneConfirmation: string;
  notes: string;
  onNameChange: (v: string) => void;
  onPhoneChange: (v: string) => void;
  onPhoneConfirmationChange: (v: string) => void;
  onNotesChange: (v: string) => void;
}

export function CheckoutForm({ nameError, submittedPhoneError, submittedConfirmationError, name, phone, phoneConfirmation, notes, onNameChange, onPhoneChange, onPhoneConfirmationChange, onNotesChange }: Props) {
  const MAX_NOTES_LENGTH = 60;
  const id = useId();
  const [phoneBlurred, setPhoneBlurred] = useState(false);
  const [confirmationBlurred, setConfirmationBlurred] = useState(false);
  const normalized = normalizePhone(phone);
  const normalizedConfirmation = normalizePhone(phoneConfirmation);
  const phoneError = submittedPhoneError || (phoneBlurred && !normalized ? PHONE_ERROR : '');
  const confirmationError = submittedConfirmationError || (confirmationBlurred && !normalizedConfirmation
    ? PHONE_ERROR
    : phoneConfirmation && normalized && normalizedConfirmation && normalized !== normalizedConfirmation
      ? 'Los números no coinciden. Revisalos antes de confirmar el pedido.'
      : '');

  return (
    <div className="bg-[#161616] border border-white/10 rounded-2xl p-4 flex flex-col gap-3 shadow-lg">
      <h3 className="text-xs font-bold uppercase tracking-widest text-white/40 mb-1 pl-1">
        Datos del cliente
      </h3>
      
      <input 
        data-checkout-field="name"
        required
        aria-label="Nombre para el pedido"
        aria-invalid={!!nameError}
        aria-describedby={nameError ? `${id}-name-error` : undefined}
        type="text" 
        placeholder="Nombre para el pedido" 
        value={name} 
        onChange={e => onNameChange(e.target.value)}
        className="bg-[#0A0A0A] border border-white/10 rounded-xl px-3 py-2.5 text-white placeholder-white/25 text-sm w-full focus:outline-none focus:border-primary/50 transition-colors" 
      />
      
      {nameError && <p id={`${id}-name-error`} role="alert" className="text-sm text-red-400">{nameError}</p>}
      <div className="space-y-2">
        <label htmlFor={`${id}-phone`} className="block text-sm font-semibold text-white/80">Celular con WhatsApp</label>
        <input
          id={`${id}-phone`}
          data-checkout-field="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          maxLength={40}
          placeholder="+54 9 362 412-3456"
          value={phone}
          onChange={e => onPhoneChange(e.target.value)}
          onBlur={() => setPhoneBlurred(true)}
          aria-invalid={!!phoneError}
          aria-describedby={`${id}-phone-error`}
          className={`bg-[#0A0A0A] border rounded-xl px-3 py-2.5 text-white placeholder-white/40 text-base w-full focus:outline-none focus:border-primary/70 transition-colors ${phoneError ? 'border-red-400' : 'border-white/10'}`}
        />
        <p id={`${id}-phone-error`} className="text-xs text-red-400" aria-live="polite">{phoneError}</p>
      </div>
      <div className="space-y-2">
        <label htmlFor={`${id}-confirmation`} className="block text-sm font-semibold text-white/80">Repetí tu celular</label>
        <input
          id={`${id}-confirmation`}
          data-checkout-field="phoneConfirmation"
          name="phoneConfirmation"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          required
          maxLength={40}
          placeholder="Volvé a escribir el mismo número"
          value={phoneConfirmation}
          onChange={e => onPhoneConfirmationChange(e.target.value)}
          onBlur={() => setConfirmationBlurred(true)}
          aria-invalid={!!confirmationError}
          aria-describedby={`${id}-confirmation-feedback`}
          className={`bg-[#0A0A0A] border rounded-xl px-3 py-2.5 text-white placeholder-white/40 text-base w-full focus:outline-none focus:border-primary/70 transition-colors ${confirmationError ? 'border-red-400' : 'border-white/10'}`}
        />
        <p id={`${id}-confirmation-feedback`} aria-live="polite" className={`text-xs ${confirmationError ? 'text-red-400' : 'text-primary'}`}>
          {confirmationError || (normalized && normalized === normalizedConfirmation ? 'Los números coinciden.' : '')}
        </p>
      </div>

      <div className="mt-2">
        <div className="flex justify-between items-center mb-1.5 pl-1">
          <label className="text-xs font-bold uppercase tracking-widest text-white/40">
            Aclaraciones / Notas
          </label>
          <span className={`text-[10px] font-mono ${notes.length >= MAX_NOTES_LENGTH ? 'text-red-400 font-bold' : 'text-white/30'}`}>
            {notes.length}/{MAX_NOTES_LENGTH}
          </span>
        </div>
        
        <textarea 
          placeholder="Ej: sin sesamo, jengibre extra, timbre roto..." 
          value={notes} 
          maxLength={MAX_NOTES_LENGTH}
          onChange={e => {
            const rawValue = e.target.value;
            const cleanValue = rawValue
              .toLowerCase()
              .replace(/[^a-zñáéíóúü\s]/g, '');
            
            onNotesChange(cleanValue);
          }}
          rows={2}
          className="bg-[#0A0A0A] border border-white/10 rounded-xl px-3 py-2.5 text-white placeholder-white/25 text-sm w-full focus:outline-none focus:border-primary/50 transition-colors resize-none" 
        />
      </div>
    </div>
  );
}
