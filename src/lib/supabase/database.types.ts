// HAND-MAINTAINED SUBSET of the database types.
//
// The Supabase CLI could not generate these here (it needs a running local
// stack: Docker + CLI, unavailable in the authoring environment). This file
// covers ONLY what the repositories use, mirroring supabase/migrations
// (20261123130000..20261124090000). When a local stack is available, replace it
// with the generated output and fix any drift the compiler reports:
//
//   supabase gen types typescript --local > src/lib/supabase/database.types.ts
//
// View columns are nullable here because the generator marks them that way;
// repositories therefore parse rows defensively instead of trusting them.
// Columns that clients cannot read/write (e.g. verification reference, consent,
// result details, any PAN) are deliberately absent.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AccountRole = 'freelancer' | 'company' | 'admin';
export type AccountState = 'active' | 'suspended' | 'closed';
export type ApplicationStatus = 'applied' | 'viewed' | 'shortlisted' | 'rejected' | 'hired';
export type ExperienceLevel = 'fresher' | 'years_1_3' | 'years_3_plus';
export type JobType = 'full_time' | 'part_time' | 'one_time_project';
export type PayType = 'per_project' | 'per_hour' | 'per_month';
export type PayStructure = 'fixed' | 'range';
export type CompanyBadge = 'verified' | 'demo_only' | 'pending' | 'not_verified';
export type EmploymentStatus = 'employed' | 'unemployed' | 'student' | 'freelancing';
export type ContentVisibility = 'private' | 'application_only' | 'logged_in' | 'public';
export type CompanySize = 'solo' | 's_2_10' | 's_11_50' | 's_51_200' | 's_200_plus';
export type SkillLevel ='beginner' | 'intermediate' | 'advanced';
export type SkillStatus = 'active' | 'pending' | 'rejected';
export type VerificationState =
  | 'not_started'
  | 'format_checked'
  | 'pending'
  | 'verified'
  | 'failed'
  | 'needs_support'
  | 'unavailable'
  | 'demo_verified';

type NoWrite = { Insert: Record<string, never>; Update: Record<string, never>; Relationships: [] };

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          role: AccountRole;
          display_name: string;
          account_state: AccountState;
          created_at: string;
          updated_at: string;
        };
        Insert: Record<string, never>; // created by the signup trigger only
        Update: { display_name?: string }; // the only client-writable column
        Relationships: [];
      };
      freelancer_profiles: {
        Row: {
          freelancer_id: string;
          headline: string | null;
          summary: string | null;
          city: string;
          employment_status: EmploymentStatus;
          experience_summary: string | null;
          availability_note: string | null;
          profile_visibility: ContentVisibility;
        };
        Insert: {
          freelancer_id: string;
          city: string;
          employment_status: EmploymentStatus;
          headline?: string | null;
          summary?: string | null;
          experience_summary?: string | null;
          availability_note?: string | null;
          profile_visibility?: ContentVisibility;
        };
        Update: {
          city?: string;
          employment_status?: EmploymentStatus;
          headline?: string | null;
          summary?: string | null;
          experience_summary?: string | null;
          availability_note?: string | null;
          profile_visibility?: ContentVisibility;
        };
        Relationships: [];
      };
      freelancer_private: {
        Row: { freelancer_id: string; phone: string; age_years: number; current_cv_version_id: string | null };
        Insert: { freelancer_id: string; phone: string; age_years: number; current_cv_version_id?: string | null };
        Update: { phone?: string; age_years?: number; current_cv_version_id?: string | null };
        Relationships: [];
      };
      freelancer_verifications: {
        // Client-readable columns only (no reference, consent or result details).
        Row: {
          freelancer_id: string;
          kind: 'pan';
          state: VerificationState;
          provider: string | null;
          is_demo: boolean;
          failure_code: string | null;
          format_checked_at: string | null;
          submitted_at: string | null;
          verified_at: string | null;
          updated_at: string;
        };
      } & NoWrite;
      industries: {
        Row: { id: number; slug: string; name: string; sort_order: number; active: boolean };
      } & NoWrite;
      job_roles: {
        Row: { id: number; industry_id: number; slug: string; name: string; active: boolean };
      } & NoWrite;
      skills: {
        Row: { id: string; name: string; industry_id: number | null; status: SkillStatus; suggested_by: string | null };
        Insert: { name: string; industry_id?: number | null; suggested_by: string };
        Update: Record<string, never>;
        Relationships: [];
      };
      freelancer_skills: {
        Row: { freelancer_id: string; skill_id: string; level: SkillLevel | null; years: number | null };
        Insert: { freelancer_id: string; skill_id: string; level?: SkillLevel | null; years?: number | null };
        Update: { level?: SkillLevel | null; years?: number | null };
        Relationships: [];
      };
      freelancer_interests: {
        Row: { id: string; freelancer_id: string; industry_id: number; role_id: number | null };
        Insert: { freelancer_id: string; industry_id: number; role_id?: number | null };
        Update: Record<string, never>;
        Relationships: [];
      };
      experience_entries: {
        Row: {
          id: string;
          freelancer_id: string;
          title: string;
          organisation_label: string | null;
          start_date: string;
          end_date: string | null;
          is_current: boolean;
          description: string | null;
          responsibilities: string | null;
          outcomes: string | null;
          visibility: ContentVisibility;
          sort_order: number;
          archived_at: string | null;
        };
        Insert: {
          freelancer_id: string;
          title: string;
          start_date: string;
          organisation_label?: string | null;
          end_date?: string | null;
          is_current?: boolean;
          description?: string | null;
          responsibilities?: string | null;
          outcomes?: string | null;
          visibility?: ContentVisibility;
          sort_order?: number;
        };
        Update: {
          title?: string;
          start_date?: string;
          organisation_label?: string | null;
          end_date?: string | null;
          is_current?: boolean;
          description?: string | null;
          responsibilities?: string | null;
          outcomes?: string | null;
          visibility?: ContentVisibility;
          sort_order?: number;
          archived_at?: string | null;
        };
        Relationships: [];
      };
      cv_versions: {
        Row: {
          id: string;
          freelancer_id: string;
          storage_path: string;
          mime_type: string;
          size_bytes: number;
          original_name: string | null;
          hidden_at: string | null;
          created_at: string;
        };
        Insert: {
          freelancer_id: string;
          storage_path: string;
          mime_type: string;
          size_bytes: number;
          original_name?: string | null;
        };
        Update: { hidden_at?: string | null };
        Relationships: [];
      };
      freelancer_skill_sectors: {
        Row: { freelancer_id: string; skill_id: string; industry_id: number };
        Insert: { freelancer_id: string; skill_id: string; industry_id: number };
        Update: Record<string, never>;
        Relationships: [];
      };
      portfolio_items: {
        // Freelancer supplied. There is deliberately no "verified" column.
        Row: {
          id: string;
          freelancer_id: string;
          title: string;
          summary: string;
          problem_brief: string | null;
          contribution_role: string;
          deliverables_text: string | null;
          tools: string[];
          period_start: string | null;
          period_end: string | null;
          outcome: string | null;
          outcome_confirmed: boolean;
          is_redacted: boolean;
          public_url: string | null;
          visibility: ContentVisibility;
          archived_at: string | null;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          freelancer_id: string;
          title: string;
          summary: string;
          contribution_role: string;
          problem_brief?: string | null;
          deliverables_text?: string | null;
          tools?: string[];
          period_start?: string | null;
          period_end?: string | null;
          outcome?: string | null;
          outcome_confirmed?: boolean;
          is_redacted?: boolean;
          public_url?: string | null;
          visibility?: ContentVisibility;
          sort_order?: number;
        };
        Update: {
          title?: string;
          summary?: string;
          contribution_role?: string;
          problem_brief?: string | null;
          deliverables_text?: string | null;
          tools?: string[];
          period_start?: string | null;
          period_end?: string | null;
          outcome?: string | null;
          outcome_confirmed?: boolean;
          is_redacted?: boolean;
          public_url?: string | null;
          visibility?: ContentVisibility;
          archived_at?: string | null;
          sort_order?: number;
        };
        Relationships: [];
      };
      portfolio_item_skills: {
        Row: { item_id: string; skill_id: string };
        Insert: { item_id: string; skill_id: string };
        Update: Record<string, never>;
        Relationships: [];
      };
      portfolio_media: {
        Row: { id: string; item_id: string; freelancer_id: string; storage_path: string; mime_type: string; size_bytes: number; kind: 'image' | 'document'; created_at: string };
        Insert: { item_id: string; freelancer_id: string; storage_path: string; mime_type: string; size_bytes: number; kind: 'image' | 'document' };
        Update: Record<string, never>;
        Relationships: [];
      };
      app_settings: {
        Row: { key: string; value: Json; updated_at: string };
      } & NoWrite;
      companies: {
        // owner_id is deliberately not client-readable; use my_company().
        Row: {
          id: string;
          name: string;
          description: string;
          industry_id: number | null;
          website: string | null;
          logo_path: string | null;
          size_band: CompanySize | null;
          business_city: string;
          social_links: string[];
        };
        Insert: Record<string, never>; // created by save_company_details() only
        Update: {
          description?: string;
          industry_id?: number | null;
          website?: string | null;
          logo_path?: string | null;
          size_band?: CompanySize | null;
          social_links?: string[];
        };
        Relationships: [];
      };
      user_preferences: {
        // job_filters never holds a location (a database trigger refuses coordinates).
        Row: { user_id: string; job_filters: Json; updated_at: string };
        Insert: { user_id: string; job_filters: Json };
        Update: { job_filters?: Json };
        Relationships: [];
      };
      projects: {
        // Read-only for clients: rows are visible only to the hired freelancer and the owning company (projects_select).
        Row: { id: string; title: string; state: 'setup' | 'active' | 'in_review' | 'revision_requested' | 'completed' | 'cancelled'; start_date: string | null; due_date: string | null; created_at: string };
      } & NoWrite;
      jobs: {
        // Writes go through save_job_draft / publish_job / close_job / revise_job_scope; only drafts can be deleted directly.
        Row: { id: string; state: 'draft' | 'open' | 'closed' | 'filled'; title: string };
      } & NoWrite;
      company_private: {
        // Owner-only. Created/changed through save_company_details().
        Row: { company_id: string };
      } & NoWrite;
      applications: {
        Row: {
          id: string;
          job_id: string;
          freelancer_id: string;
          status: ApplicationStatus;
          note: string | null;
          cv_version_id: string;
          viewed_at: string | null;
          decided_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Record<string, never>; // RPC only (apply_to_job)
        Update: Record<string, never>; // RPC only
        Relationships: [];
      };
    };
    Views: {
      company_public: {
        // Public-able company fields only: never GSTIN, phone, e-mail or address.
        Row: {
          id: string | null;
          name: string | null;
          description: string | null;
          industry_id: number | null;
          website: string | null;
          logo_path: string | null;
          size_band: CompanySize | null;
          business_city: string | null;
          verification_badge: CompanyBadge | null;
          social_links: string[] | null;
        };
        Relationships: [];
      };
      job_feed: {
        Row: {
          id: string | null;
          company_id: string | null;
          company_name: string | null;
          company_badge: CompanyBadge | null;
          title: string | null;
          description: string | null;
          industry_id: number | null;
          role_id: number | null;
          experience_level: ExperienceLevel | null;
          job_type: JobType | null;
          pay_type: PayType | null;
          pay_structure: PayStructure | null;
          pay_min_paise: number | null;
          pay_max_paise: number | null;
          currency: string | null;
          city: string | null;
          is_remote: boolean | null;
          deadline_at: string | null;
          published_at: string | null;
          search: unknown;
        };
        Relationships: [];
      };
      // Workroom tables: members only (RLS). Reads for display use the list_project_* functions.
      project_tasks: {
        Row: { id: string; project_id: string; title: string; description: string | null; assignee_id: string | null; due_date: string | null; priority: 'low' | 'normal' | 'high'; status: 'todo' | 'in_progress' | 'in_review' | 'done'; milestone_id: string | null; created_by: string };
        Insert: { project_id: string; title: string; description?: string | null; assignee_id?: string | null; due_date?: string | null; priority?: 'low' | 'normal' | 'high'; milestone_id?: string | null; created_by: string };
        Update: { title?: string; description?: string | null; assignee_id?: string | null; due_date?: string | null; priority?: 'low' | 'normal' | 'high'; status?: 'todo' | 'in_progress' | 'in_review' | 'done'; milestone_id?: string | null };
        Relationships: [];
      };
      project_milestones: {
        Row: { id: string; project_id: string; title: string; expected_output: string | null; due_date: string | null; status: 'not_started' | 'in_progress' | 'submitted' | 'approved' | 'revision_requested'; amount_paise: number | null; terms_note: string | null };
        Insert: { project_id: string; title: string; expected_output?: string | null; due_date?: string | null; amount_paise?: number | null; terms_note?: string | null; sort_order?: number; created_by: string };
        Update: { title?: string; expected_output?: string | null; due_date?: string | null; amount_paise?: number | null; terms_note?: string | null; status?: 'not_started' | 'in_progress' | 'submitted' | 'approved' | 'revision_requested' };
        Relationships: [];
      };
      project_files: {
        Row: { id: string; project_id: string; uploader_id: string; storage_bucket: string; storage_path: string; original_name: string | null; mime_type: string; size_bytes: number };
        Insert: { project_id: string; uploader_id: string; storage_bucket: 'project-files' | 'deliverables'; storage_path: string; original_name?: string | null; mime_type: string; size_bytes: number; task_id?: string | null; milestone_id?: string | null; version_label?: string | null };
        Update: { deleted_at?: string | null };
        Relationships: [];
      };
      deliverables: {
        Row: { id: string; project_id: string; title: string; state: string };
        Insert: { project_id: string; title: string; description?: string | null; acceptance_criteria?: string | null; expected_format?: string | null; milestone_id?: string | null; task_id?: string | null; due_date?: string | null; created_by: string };
        Update: Record<string, never>; // edits go through update_deliverable so they are recorded
        Relationships: [];
      };
      // Owner-company-only (RLS); freelancers have no grant or policy.
      employer_private_notes: {
        Row: { id: string; application_id: string; company_id: string; author_id: string; body: string; created_at: string; updated_at: string };
        Insert: { application_id: string; company_id: string; author_id: string; body: string };
        Update: { body?: string };
        Relationships: [];
      };
    };
    Functions: {
      get_project_overview: { Args: { p_project: string }; Returns: Json };
      update_project_dates: { Args: { p_project: string; p_start: string | null; p_due: string | null }; Returns: undefined };
      list_project_tasks: { Args: { p_project: string }; Returns: Json };
      list_task_comments: { Args: { p_task: string }; Returns: Json };
      add_task_comment: { Args: { p_task: string; p_body: string }; Returns: string };
      list_project_milestones: { Args: { p_project: string }; Returns: Json };
      list_project_files: { Args: { p_project: string }; Returns: Json };
      list_project_deliverables: { Args: { p_project: string }; Returns: Json };
      list_project_activity: { Args: { p_project: string; p_limit?: number; p_offset?: number }; Returns: Json };
      submit_deliverable: { Args: { p_deliverable_id: string; p_kind: 'file' | 'link'; p_file_id?: string; p_external_url?: string; p_note?: string }; Returns: string };
      review_deliverable: { Args: { p_version_id: string; p_decision: 'approved' | 'changes_requested'; p_feedback?: string }; Returns: string };
      list_project_messages: { Args: { p_project: string; p_task?: string; p_deliverable?: string; p_before_at?: string; p_before_id?: string; p_limit?: number }; Returns: Json };
      send_project_message: { Args: { p_project: string; p_body: string; p_task?: string; p_deliverable?: string; p_client_id?: string }; Returns: string };
      edit_project_message: { Args: { p_id: string; p_body: string }; Returns: undefined };
      delete_project_message: { Args: { p_id: string }; Returns: undefined };
      list_my_notifications: { Args: { p_unread_only?: boolean; p_limit?: number; p_before_at?: string; p_before_id?: string }; Returns: Json };
      unread_notification_count: { Args: Record<string, never>; Returns: number };
      mark_notification_read: { Args: { p_id: string }; Returns: undefined };
      mark_all_notifications_read: { Args: Record<string, never>; Returns: number };
      get_notification_preferences: { Args: Record<string, never>; Returns: Json };
      set_notification_preference: { Args: { p_category: string; p_enabled: boolean }; Returns: undefined };
      update_deliverable: { Args: { p_id: string; p_title: string; p_description: string; p_acceptance: string; p_expected_format: string; p_due: string | null; p_milestone: string | null; p_task: string | null; p_reason: string }; Returns: undefined };
      get_deliverable_version: { Args: { p_version_id: string }; Returns: Json };
      get_application_project: { Args: { p_application_id: string }; Returns: Json };
      set_project_state: { Args: { p_project_id: string; p_to: 'active' | 'in_review' | 'revision_requested' | 'completed' | 'cancelled'; p_reason?: string }; Returns: undefined };
      apply_to_job: { Args: { p_job_id: string; p_note?: string }; Returns: string };
      open_application: { Args: { p_application_id: string }; Returns: ApplicationStatus };
      update_application_status: {
        Args: { p_application_id: string; p_to: ApplicationStatus; p_reason?: string };
        Returns: ApplicationStatus;
      };
      hire_applicant: { Args: { p_application_id: string }; Returns: string };
      my_company: { Args: Record<string, never>; Returns: Json };
      reorder_profile_items: { Args: { p_kind: 'portfolio' | 'experience'; p_ids: string[] }; Returns: undefined };
      public_freelancer_profile: { Args: { p_freelancer: string }; Returns: Json };
      save_job_draft: { Args: { p_job_id: string | null; p_data: Json; p_required?: string[] | null; p_preferred?: string[] | null; p_client_request_id?: string | null }; Returns: string };
      get_my_job: { Args: { p_job_id: string }; Returns: Json };
      list_my_jobs: { Args: { p_state?: 'draft' | 'open' | 'closed' | 'filled'; p_limit?: number; p_offset?: number }; Returns: Json };
      revise_job_scope: { Args: { p_job_id: string; p_changes: Json; p_reason: string }; Returns: number };
      publish_job: { Args: { p_job_id: string }; Returns: undefined };
      close_job: { Args: { p_job_id: string }; Returns: undefined };
      application_preview: { Args: { p_job_id: string }; Returns: Json };
      save_job: { Args: { p_job_id: string }; Returns: undefined };
      unsave_job: { Args: { p_job_id: string }; Returns: undefined };
      list_saved_jobs: { Args: { p_limit?: number; p_offset?: number }; Returns: Json };
      get_job_match: { Args: { p_job_id: string }; Returns: Json };
      list_recommended_jobs: { Args: { p_limit?: number; p_offset?: number }; Returns: Json };
      dismiss_job_recommendation: { Args: { p_job_id: string }; Returns: undefined };
      restore_job_recommendations: { Args: { p_job_id?: string }; Returns: number };
      get_matching_preferences: { Args: Record<string, never>; Returns: Json };
      set_matching_preference: { Args: { p_key: string; p_value: boolean }; Returns: undefined };
      report_job: { Args: { p_job_id: string; p_category: string; p_details?: string }; Returns: Json };
      report_company: { Args: { p_company_id: string; p_category: string; p_details?: string }; Returns: Json };
      report_applicant: { Args: { p_application_id: string; p_category: string; p_details?: string }; Returns: Json };
      report_project_party: { Args: { p_project_id: string; p_category: string; p_details?: string }; Returns: Json };
      list_my_reports: { Args: Record<string, never>; Returns: Json };
      list_reports: { Args: { p_state?: string; p_limit?: number; p_offset?: number }; Returns: Json };
      get_report: { Args: { p_id: string }; Returns: Json };
      moderator_start_review: { Args: { p_id: string }; Returns: undefined };
      moderator_add_note: { Args: { p_id: string; p_note: string }; Returns: undefined };
      moderator_resolve_report: { Args: { p_id: string; p_decision: string; p_outcome: string | null; p_rationale: string }; Returns: undefined };
      list_my_applications: { Args: { p_limit?: number; p_offset?: number }; Returns: Json };
      get_my_application: { Args: { p_application_id: string }; Returns: Json };
      search_open_jobs: { Args: Record<string, unknown>; Returns: Json };
      get_job_detail: { Args: { p_job_id: string }; Returns: Json };
      track_job_view: { Args: { p_job_id: string; p_source: string }; Returns: undefined };
      get_applicant_detail: { Args: { p_application_id: string }; Returns: Json };
      list_job_applicants: { Args: { p_job_id: string; p_status?: ApplicationStatus; p_limit?: number; p_offset?: number }; Returns: Json };
      save_company_details: {
        Args: {
          p_name: string;
          p_description: string;
          p_business_city: string;
          p_gstin: string;
          p_phone: string;
          p_contact_email: string;
          p_address_line: string;
        };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

