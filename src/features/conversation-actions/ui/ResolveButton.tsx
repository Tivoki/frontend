'use client';

import { useState } from 'react';
import type { ConversationDetail } from '~/entities/conversation';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
} from '~/shared/ui/kit';
import { useConversationAction } from '../model/use-conversation-action';

interface ResolveButtonProps {
  conversation: ConversationDetail;
  /** Newest visitor message seq actually shown to the operator. */
  lastSeenVisitorSeq: number;
}

/**
 * The single "finish" action: resolves the handoff and closes the
 * conversation. Refused (409) if the visitor wrote after what was shown.
 */
export const ResolveButton = ({
  conversation,
  lastSeenVisitorSeq,
}: ResolveButtonProps) => {
  const action = useConversationAction(conversation.workspaceId, conversation.id);
  const escalation = conversation.activeEscalation;
  const [snapshot, setSnapshot] = useState<{
    revision: number;
    seq: number;
    escalationId: string;
  } | null>(null);
  const unread = lastSeenVisitorSeq < conversation.lastVisitorSeq;
  const changed =
    !snapshot ||
    snapshot.revision !== conversation.revision ||
    snapshot.escalationId !== escalation?.id;
  if (!escalation || !conversation.capabilities.canResolve) return null;
  return (
    <AlertDialog
      onOpenChange={(open) =>
        setSnapshot(
          open && escalation
            ? {
                revision: conversation.revision,
                seq: lastSeenVisitorSeq,
                escalationId: escalation.id,
              }
            : null,
        )
      }
    >
      <AlertDialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          disabled={action.isPending || unread}
          title={unread ? 'Read the latest visitor message before resolving' : undefined}
        >
          Resolve
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Resolve and close this conversation?</AlertDialogTitle>
          <AlertDialogDescription>
            Nobody will answer until the visitor writes again. A new visitor message
            reopens this conversation with the assistant; the history stays.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          {changed && (
            <p className="text-destructive text-sm">
              Conversation changed. Cancel and review the latest messages.
            </p>
          )}
          <AlertDialogAction
            disabled={changed || action.isPending}
            onClick={() =>
              snapshot &&
              action.mutate({
                action: {
                  type: 'RESOLVE',
                  escalationId: snapshot.escalationId,
                  lastSeenVisitorSeq: snapshot.seq,
                },
                expectedRevision: snapshot.revision,
              })
            }
          >
            Resolve
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
