import { MessageThread } from './MessageThread';
import { WorkroomData, Section } from './WorkroomParts';
import { getOverview } from '../workroomRepository';

/** Project discussion: all messages, with the task or deliverable each one belongs to. Members only. */
export function DiscussionScreen({ projectId }: { projectId: string }) {
  return (
    <WorkroomData projectId={projectId} title="Discussion" loader={getOverview}>
      {({ o }) => (
        <Section title="Messages" note="Plain text, visible only to the company and the hired freelancer. Task and deliverable comments also appear here with their item.">
          <MessageThread projectId={projectId} writable={o.viewer.writable} showItem />
        </Section>
      )}
    </WorkroomData>
  );
}
