import { FormSection } from '@ponti-studios/ui/forms';
import { LoaderCircle, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog';
import { useCreateCollection } from '~/hooks/use-collections';

import { VisibilityRow } from './visibility-select';

export function CreateCollectionDialog({ trigger }: { trigger?: React.ReactNode }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'shared'>('private');
  const createCollection = useCreateCollection();

  const trimmedName = name.trim();

  function handleSubmit() {
    if (!trimmedName) return;
    createCollection.mutate(
      { name: trimmedName, description: description.trim() || undefined, visibility },
      {
        onSuccess: ({ collection }) => {
          setName('');
          setDescription('');
          setVisibility('private');
          setOpen(false);
          void navigate(`/collections/${collection.id}`, { viewTransition: true });
        },
      },
    );
  }

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <Plus /> New collection
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New collection</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <FormSection>
            <FormSection.Input
              label="Name"
              onChange={(event) => setName(event.target.value)}
              placeholder="Lake Arrowhead"
              value={name}
            />
            <FormSection.TextArea
              label="Description"
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional"
              value={description}
            />
            <VisibilityRow onChange={setVisibility} value={visibility} />
          </FormSection>
          {createCollection.isError ? (
            <p className="text-sm text-destructive">Could not create collection.</p>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            disabled={createCollection.isPending || !trimmedName}
            onClick={handleSubmit}
            type="button"
          >
            {createCollection.isPending ? (
              <>
                <LoaderCircle className="animate-spin" /> Creating…
              </>
            ) : (
              'Create'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
