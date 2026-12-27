import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertTriangle, Loader2, ShieldAlert } from 'lucide-react';

interface DeleteUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  userToDelete: { uid: string; email: string; displayName?: string } | null;
  onConfirm: (targetUid: string) => Promise<void>;
}

export function DeleteUserModal({ isOpen, onClose, userToDelete, onConfirm }: DeleteUserModalProps) {
  const [confirmText, setConfirmText] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (!userToDelete || confirmText !== 'DELETE') {
      setError('Please type "DELETE" to confirm');
      return;
    }

    setIsVerifying(true);
    setError(null);

    try {
      await onConfirm(userToDelete.uid);
      setConfirmText('');
      onClose();
    } catch (err: any) {
      console.error('Deletion failed:', err);
      setError('Deletion failed. ' + (err.message || 'Please try again.'));
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[440px] border-[#D6D0C4] bg-[#FFFEFB] text-[#1A1715] rounded-sm p-6 md:p-8 shadow-2xl">
        <DialogHeader className="space-y-3">
          <div className="mx-auto w-12 h-12 rounded-sm bg-red-50 border border-red-200 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6 text-red-700" />
          </div>
          <DialogTitle className="text-center font-display-impeccable text-xl font-bold text-[#1A1715] tracking-tight">
            Permanent Account Deletion
          </DialogTitle>
          <DialogDescription className="text-center text-sm text-[#524C44] leading-relaxed">
            This action is <span className="font-semibold text-red-700">irreversible</span>. All wedding portals, RSVPs, orders, and authentication records for{' '}
            <span className="font-semibold text-[#1A1715]">{userToDelete?.email}</span> will be permanently removed.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-3">
          <div className="p-3.5 bg-[#EFECE5] border border-[#D6D0C4] rounded-sm flex gap-3">
            <AlertTriangle className="w-4 h-4 text-[#C55221] shrink-0 mt-0.5" />
            <p className="text-xs text-[#1A1715] leading-relaxed">
              Type <span className="font-mono font-bold">DELETE</span> below to confirm. This action is recorded in the platform audit log.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirm" className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#524C44]">
              Confirmation Phrase
            </Label>
            <Input
              id="confirm"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Type DELETE"
              className="border-[#D6D0C4] bg-[#F8F6F1] text-[#1A1715] rounded-sm font-mono focus-visible:ring-[#C55221]"
            />
            {error && <p className="text-xs font-semibold text-red-700 mt-1">{error}</p>}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-3 pt-2">
          <Button
            variant="outline"
            onClick={onClose}
            disabled={isVerifying}
            className="border-[#D6D0C4] bg-[#FFFEFB] text-[#524C44] hover:bg-[#EFECE5] hover:text-[#1A1715] rounded-sm font-semibold text-xs px-4 py-2"
          >
            Cancel
          </Button>
          <Button
            disabled={isVerifying || confirmText !== 'DELETE'}
            onClick={handleConfirm}
            className="bg-red-700 hover:bg-red-800 text-white font-semibold text-xs rounded-sm px-4 py-2"
          >
            {isVerifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Deleting...
              </>
            ) : (
              'Confirm Permanent Deletion'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
