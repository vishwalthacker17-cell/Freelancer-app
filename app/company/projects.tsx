import { ProjectsListScreen } from '@/features/workroom/screens/ProjectsListScreen';

// The company's projects (existing workroom data; the database shows only projects for jobs this company owns).
export default function CompanyProjects() {
  return <ProjectsListScreen role="company" />;
}
