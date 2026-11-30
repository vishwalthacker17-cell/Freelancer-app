import { ProjectsListScreen } from '@/features/workroom/screens/ProjectsListScreen';

// The freelancer's projects (existing workroom data; the database shows only projects they were hired for).
export default function FreelancerProjects() {
  return <ProjectsListScreen role="freelancer" />;
}
