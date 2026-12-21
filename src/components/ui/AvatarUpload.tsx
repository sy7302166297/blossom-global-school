import { useRef, useState, type ChangeEvent } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { useLanguage } from '@/i18n/LanguageContext';
import { uploadAvatarFile, validateAvatarFile } from '@/lib/avatars';

interface AvatarUploadProps {
  value: string | null | undefined;
  name: string;
  initials?: string;
  /** Storage folder prefix inside the "avatars" bucket, e.g. user.id or "students/temp" */
  folderPath: string;
  /** Called immediately after upload succeeds with the new public URL */
  onUploaded: (publicUrl: string) => void | Promise<void>;
  /** Optional handler to clear the photo */
  onRemove?: () => void | Promise<void>;
  size?: 'lg' | 'xl';
  toneClass?: string;
  hint?: string;
  disabled?: boolean;
}

export function AvatarUpload({
  value,
  name,
  initials,
  folderPath,
  onUploaded,
  onRemove,
  size = 'xl',
  toneClass = 'bg-navy-800 text-white',
  hint,
  disabled = false,
}: AvatarUploadProps) {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input so choosing the same file again still triggers onChange
    event.target.value = '';
    if (!file) return;

    const validationError = validateAvatarFile(file);
    if (validationError) {
      setError(
        isHi
          ? 'कृपया JPG, PNG या WEBP फ़ोटो चुनें (अधिकतम 2 MB)।'
          : validationError
      );
      return;
    }

    setError(null);
    setIsUploading(true);
    try {
      const publicUrl = await uploadAvatarFile(file, folderPath);
      await onUploaded(publicUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isHi
            ? 'फ़ोटो अपलोड करने में विफल।'
            : 'Failed to upload photo.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative">
        <Avatar
          src={value}
          name={name}
          initials={initials}
          size={size}
          toneClass={toneClass}
          className="ring-2 ring-slate-200 shadow-sm"
        />

        <button
          type="button"
          disabled={disabled || isUploading}
          onClick={() => inputRef.current?.click()}
          aria-label={isHi ? 'प्रोफ़ाइल फ़ोटो अपलोड करें' : 'Upload profile photo'}
          title={isHi ? 'फ़ोटो बदलें (JPG/PNG/WEBP, अधिकतम 2 MB)' : 'Change photo (JPG/PNG/WEBP, max 2 MB)'}
          className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-navy-800 text-white shadow-sm transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isUploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled || isUploading}
          onClick={() => inputRef.current?.click()}
          className="text-[11px] font-semibold text-accent-700 hover:text-navy-900 disabled:opacity-50"
        >
          {isUploading
            ? isHi
              ? 'अपलोड हो रहा है...'
              : 'Uploading...'
            : value
              ? isHi
                ? 'फ़ोटो बदलें'
                : 'Change Photo'
              : isHi
                ? 'फ़ोटो अपलोड करें'
                : 'Upload Photo'}
        </button>

        {value && onRemove && (
          <button
            type="button"
            disabled={disabled || isUploading}
            onClick={() => void onRemove()}
            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-rose-600 hover:text-rose-700 disabled:opacity-50"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            <span>{isHi ? 'हटाएं' : 'Remove'}</span>
          </button>
        )}
      </div>

      <p className="text-center text-[10px] text-slate-400">
        {hint ?? (isHi ? 'JPG, PNG या WEBP • अधिकतम 2 MB' : 'JPG, PNG or WEBP • Max 2 MB')}
      </p>

      {error && (
        <p role="alert" className="max-w-[220px] text-center text-[11px] font-medium text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
