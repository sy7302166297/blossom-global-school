
import { useState, type FormEvent } from 'react';
import { getSupabaseClient } from '@/lib/supabase'; // agar path alag ho toh apne project ke hisaab se adjust kar lena

export function ChangePasswordCard() {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const handleUpdate = async (e: FormEvent) => {
    e.preventDefault();
    setMessage('');

    if (newPassword.length < 6) {
      setMessage('Password kam se kam 6 characters ka hona chahiye.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage('Dono password match nahi kar rahe.');
      return;
    }

    setLoading(true);
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setLoading(false);

    if (error) {
      setMessage('Error: ' + error.message);
    } else {
      setMessage('Password successfully change ho gaya!');
      setNewPassword('');
      setConfirmPassword('');
    }
  };

  return (
    <form onSubmit={handleUpdate} className="rounded-xl border p-4 space-y-3 bg-white">
      <h3 className="text-lg font-semibold">Change Password</h3>
      <input
        type="password"
        placeholder="New Password"
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        className="w-full rounded-lg border px-3 py-2"
        required
      />
      <input
        type="password"
        placeholder="Confirm New Password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        className="w-full rounded-lg border px-3 py-2"
        required
      />
      <button
        type="submit"
        disabled={loading}
        className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {loading ? 'Updating...' : 'Update Password'}
      </button>
      {message && <p className="text-sm text-gray-700">{message}</p>}
    </form>
  );
}
