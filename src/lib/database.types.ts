export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Table<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        { id: string; display_name: string | null; avatar_url: string | null; created_at: string; updated_at: string },
        { id: string; display_name?: string | null; avatar_url?: string | null }
      >;
      workspaces: Table<
        { id: string; name: string; default_currency: string; timezone: string; created_by: string; created_at: string; updated_at: string },
        { id?: string; name?: string; default_currency?: string; timezone?: string; created_by: string }
      >;
      workspace_members: Table<
        { workspace_id: string; user_id: string; role: "owner" | "member"; created_at: string },
        { workspace_id: string; user_id: string; role?: "owner" | "member" }
      >;
      annual_plans: Table<
        { id: string; workspace_id: string; year: number; title: string; vision_statement: string | null; theme: string | null; starts_on: string; ends_on: string; status: "draft" | "active" | "completed" | "archived"; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; year: number; title: string; vision_statement?: string | null; theme?: string | null; starts_on: string; ends_on: string; status?: "draft" | "active" | "completed" | "archived" }
      >;
      pillars: Table<
        { id: string; workspace_id: string; annual_plan_id: string; short_code: string; name: string; description: string; icon: string; color: string; display_order: number; is_active: boolean; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; annual_plan_id: string; short_code: string; name: string; description?: string; icon?: string; color?: string; display_order: number; is_active?: boolean }
      >;
      financial_categories: Table<
        { id: string; workspace_id: string; category_type: "income" | "expense"; name: string; description: string; icon: string; color: string; is_default: boolean; is_active: boolean; display_order: number; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; category_type: "income" | "expense"; name: string; description?: string; icon?: string; color?: string; is_default?: boolean; is_active?: boolean; display_order?: number }
      >;
      financial_accounts: Table<
        { id: string; workspace_id: string; name: string; account_type: "cash" | "bank" | "mobile_wallet" | "savings" | "other"; currency: string; opening_balance_minor: number; institution_name: string | null; is_active: boolean; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; name: string; account_type: "cash" | "bank" | "mobile_wallet" | "savings" | "other"; currency: string; opening_balance_minor?: number; institution_name?: string | null; is_active?: boolean }
      >;
      financial_transactions: Table<
        { id: string; workspace_id: string; request_key: string; transaction_type: "income" | "expense" | "transfer"; source_account_id: string; destination_account_id: string | null; category_id: string | null; debt_id: string | null; principal_minor: number | null; interest_minor: number | null; reversal_of_id: string | null; currency: string; amount_minor: number; occurred_on: string; description: string; notes: string; reference: string; created_by: string; created_at: string },
        { id?: string; workspace_id: string; request_key: string; transaction_type: "income" | "expense" | "transfer"; source_account_id: string; destination_account_id?: string | null; category_id?: string | null; debt_id?: string | null; principal_minor?: number | null; interest_minor?: number | null; reversal_of_id?: string | null; currency: string; amount_minor: number; occurred_on: string; description: string; notes?: string; reference?: string; created_by: string }
      >;
      transaction_entries: Table<
        { id: string; workspace_id: string; transaction_id: string; account_id: string | null; category_id: string | null; debt_id: string | null; amount_minor: number; created_at: string },
        { id?: string; workspace_id: string; transaction_id: string; account_id?: string | null; category_id?: string | null; debt_id?: string | null; amount_minor: number }
      >;
      budgets: Table<
        { id: string; workspace_id: string; request_key: string; name: string; category_id: string; amount_minor: number; currency: string; period: "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "custom"; starts_on: string; ends_on: string | null; is_active: boolean; created_by: string; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; request_key: string; name: string; category_id: string; amount_minor: number; currency: string; period: "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "custom"; starts_on: string; ends_on?: string | null; is_active?: boolean; created_by: string }
      >;
      savings_goals: Table<
        { id: string; workspace_id: string; request_key: string; title: string; description: string; target_amount_minor: number; currency: string; target_account_id: string; deadline: string | null; contribution_frequency: "weekly" | "monthly"; is_active: boolean; created_by: string; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; request_key: string; title: string; description?: string; target_amount_minor: number; currency: string; target_account_id: string; deadline?: string | null; contribution_frequency?: "weekly" | "monthly"; is_active?: boolean; created_by: string }
      >;
      savings_contributions: Table<
        { id: string; workspace_id: string; goal_id: string; transaction_id: string; amount_minor: number; contributed_on: string; note: string; created_at: string },
        { id?: string; workspace_id: string; goal_id: string; transaction_id: string; amount_minor: number; contributed_on: string; note?: string }
      >;
      debts: Table<
        { id: string; workspace_id: string; request_key: string; name: string; counterparty: string; direction: "payable" | "receivable"; original_amount_minor: number; currency: string; annual_interest_rate: number; starts_on: string; due_on: string | null; notes: string; is_active: boolean; created_by: string; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; request_key: string; name: string; counterparty?: string; direction: "payable" | "receivable"; original_amount_minor: number; currency: string; annual_interest_rate?: number; starts_on: string; due_on?: string | null; notes?: string; is_active?: boolean; created_by: string }
      >;
      debt_payments: Table<
        { id: string; workspace_id: string; debt_id: string; transaction_id: string; principal_minor: number; interest_minor: number; paid_on: string; note: string; created_at: string },
        { id?: string; workspace_id: string; debt_id: string; transaction_id: string; principal_minor: number; interest_minor: number; paid_on: string; note?: string }
      >;
      achievements: Table<
        { id: string; workspace_id: string; pillar_id: string | null; related_goal_id: string | null; source_kind: "goal" | "milestone" | null; source_id: string | null; title: string; description: string; achievement_type: "personal" | "career" | "learning" | "health" | "financial" | "spiritual" | "goal" | "milestone" | "other"; achieved_on: string; notes: string; created_by: string; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; pillar_id?: string | null; related_goal_id?: string | null; source_kind?: "goal" | "milestone" | null; source_id?: string | null; title: string; description?: string; achievement_type?: "personal" | "career" | "learning" | "health" | "financial" | "spiritual" | "goal" | "milestone" | "other"; achieved_on?: string; notes?: string; created_by: string }
      >;
      journal_entries: Table<
        { id: string; workspace_id: string; owner_id: string; title: string; content: string; entry_type: "daily" | "gratitude" | "spiritual" | "weekly" | "monthly" | "lesson" | "note"; entry_date: string; mood: number | null; tags: string[]; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; owner_id: string; title: string; content: string; entry_type?: "daily" | "gratitude" | "spiritual" | "weekly" | "monthly" | "lesson" | "note"; entry_date?: string; mood?: number | null; tags?: string[] }
      >;
      calendar_events: Table<
        { id: string; workspace_id: string; title: string; description: string; event_type: "personal" | "activity" | "review"; starts_at: string; ends_at: string; is_all_day: boolean; related_goal_id: string | null; related_task_id: string | null; created_by: string; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; title: string; description?: string; event_type?: "personal" | "activity" | "review"; starts_at: string; ends_at: string; is_all_day?: boolean; related_goal_id?: string | null; related_task_id?: string | null; created_by: string }
      >;
      reviews: Table<
        { id: string; workspace_id: string; owner_id: string; review_type: "monthly" | "annual"; period_start: string; period_end: string; accomplishments: string; biggest_achievement: string; goals_progress: string; struggles: string; lessons_learned: string; improvements: string; next_priorities: string; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; owner_id: string; review_type: "monthly" | "annual"; period_start: string; period_end: string; accomplishments?: string; biggest_achievement?: string; goals_progress?: string; struggles?: string; lessons_learned?: string; improvements?: string; next_priorities?: string }
      >;
      review_metrics: Table<
        { id: string; workspace_id: string; review_id: string; metric_key: "goals_completed" | "milestones_completed" | "tasks_completed" | "habit_checkins" | "achievements_recorded" | "journal_entries"; metric_value: number; unit: string; calculated_at: string },
        { id?: string; workspace_id: string; review_id: string; metric_key: "goals_completed" | "milestones_completed" | "tasks_completed" | "habit_checkins" | "achievements_recorded" | "journal_entries"; metric_value?: number; unit?: string }
      >;
      user_preferences: Table<
        { user_id: string; workspace_id: string; theme: "light" | "dark" | "system"; currency: string; timezone: string; annual_plan_start_month: number; notifications: Json; created_at: string; updated_at: string },
        { user_id: string; workspace_id: string; theme?: "light" | "dark" | "system"; currency?: string; timezone?: string; annual_plan_start_month?: number; notifications?: Json }
      >;
      notifications: Table<
        { id: string; workspace_id: string; user_id: string; notification_type: "task_due" | "event_upcoming" | "system"; title: string; body: string; href: string; dedupe_key: string; scheduled_for: string; read_at: string | null; push_claimed_at: string | null; push_sent_at: string | null; created_at: string },
        { id?: string; workspace_id: string; user_id: string; notification_type: "task_due" | "event_upcoming" | "system"; title: string; body?: string; href?: string; dedupe_key: string; scheduled_for: string; read_at?: string | null; push_claimed_at?: string | null; push_sent_at?: string | null }
      >;
      push_subscriptions: Table<
        { id: string; workspace_id: string; user_id: string; endpoint: string; p256dh: string; auth: string; expiration_time: number | null; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; user_id: string; endpoint: string; p256dh: string; auth: string; expiration_time?: number | null; created_at?: string; updated_at?: string }
      >;
      goals: Table<
        { id: string; workspace_id: string; annual_plan_id: string; pillar_id: string; title: string; description: string; category: string | null; measurement_type: "numeric" | "milestone" | "binary" | "habit" | "qualitative"; target_value: number | null; current_value: number | null; measurement_unit: string | null; starts_on: string | null; deadline: string | null; priority: "low" | "medium" | "high" | "critical"; status: "not_started" | "in_progress" | "completed" | "on_hold" | "cancelled"; manual_progress: number | null; progress_note: string | null; completed_at: string | null; archived_at: string | null; created_by: string; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; annual_plan_id: string; pillar_id: string; title: string; description?: string; category?: string | null; measurement_type: "numeric" | "milestone" | "binary" | "habit" | "qualitative"; target_value?: number | null; current_value?: number | null; measurement_unit?: string | null; starts_on?: string | null; deadline?: string | null; priority?: "low" | "medium" | "high" | "critical"; status?: "not_started" | "in_progress" | "completed" | "on_hold" | "cancelled"; manual_progress?: number | null; progress_note?: string | null; created_by: string }
      >;
      milestones: Table<
        { id: string; workspace_id: string; goal_id: string; title: string; description: string; target_date: string | null; status: "not_started" | "in_progress" | "completed" | "on_hold"; completed_at: string | null; sort_order: number; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; goal_id: string; title: string; description?: string; target_date?: string | null; status?: "not_started" | "in_progress" | "completed" | "on_hold"; completed_at?: string | null; sort_order?: number }
      >;
      tasks: Table<
        { id: string; workspace_id: string; goal_id: string | null; milestone_id: string | null; title: string; description: string; priority: "low" | "medium" | "high" | "critical"; status: "todo" | "in_progress" | "completed" | "cancelled"; due_at: string | null; completed_at: string | null; created_by: string; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; goal_id?: string | null; milestone_id?: string | null; title: string; description?: string; priority?: "low" | "medium" | "high" | "critical"; status?: "todo" | "in_progress" | "completed" | "cancelled"; due_at?: string | null; completed_at?: string | null; created_by: string }
      >;
      habits: Table<
        { id: string; workspace_id: string; annual_plan_id: string; pillar_id: string; linked_goal_id: string | null; title: string; description: string; frequency: "daily" | "weekly" | "custom"; schedule: Json; starts_on: string; ends_on: string | null; target_per_period: number; is_active: boolean; created_at: string; updated_at: string },
        { id?: string; workspace_id: string; annual_plan_id: string; pillar_id: string; linked_goal_id?: string | null; title: string; description?: string; frequency?: "daily" | "weekly" | "custom"; schedule?: Json; starts_on?: string; ends_on?: string | null; target_per_period?: number; is_active?: boolean }
      >;
      habit_logs: Table<
        { id: string; workspace_id: string; habit_id: string; logged_for: string; completed: boolean; quantity: number | null; note: string | null; created_at: string },
        { id?: string; workspace_id: string; habit_id: string; logged_for: string; completed?: boolean; quantity?: number | null; note?: string | null }
      >;
    };
    Views: {
      financial_account_balances: {
        Row: { account_id: string; workspace_id: string; name: string; account_type: "cash" | "bank" | "mobile_wallet" | "savings" | "other"; currency: string; is_active: boolean; balance_minor: number };
        Relationships: [];
      };
      debt_balances: {
        Row: { debt_id: string; workspace_id: string; name: string; counterparty: string; direction: "payable" | "receivable"; original_amount_minor: number; currency: string; annual_interest_rate: number; starts_on: string; due_on: string | null; is_active: boolean; outstanding_minor: number };
        Relationships: [];
      };
    };
    Functions: {
      ensure_workspace: { Args: Record<never, never>; Returns: string };
      remove_financial_account: { Args: { target_workspace: string; target_account: string }; Returns: string };
      save_financial_transaction: { Args: { target_workspace: string; request_key: string; target_type: string; source_account: string; target_amount_minor: number; target_category: string | null; target_destination: string | null; target_occurred_on: string; target_description: string; target_notes?: string; target_reference?: string }; Returns: string };
      create_savings_plan_v2: { Args: { target_workspace: string; request_key: string; target_title: string; target_description: string; target_amount_minor: number; target_account: string; target_deadline: string; target_frequency: string }; Returns: string };
      save_financial_transaction_v3: { Args: { target_workspace: string; request_token: string; target_type: string; source_account: string; target_amount_minor: number; target_category: string | null; target_destination: string | null; target_occurred_on: string; target_description: string; target_notes?: string; target_reference?: string }; Returns: string };
      create_savings_plan_v3: { Args: { target_workspace: string; request_token: string; target_title: string; target_description: string; target_amount_minor: number; target_account: string; target_deadline: string; target_frequency: string }; Returns: string };
      record_savings_contribution_v2: { Args: { target_workspace: string; request_token: string; target_goal: string; source_account: string; target_amount_minor: number; target_contributed_on: string; target_note?: string }; Returns: string };
      create_custom_pillar: { Args: { target_annual_plan: string; target_short_code: string; target_name: string; target_description?: string; target_icon?: string; target_color?: string }; Returns: string };
      record_financial_transaction: { Args: { target_workspace: string; request_key: string; target_type: "income" | "expense" | "transfer"; source_account: string; target_amount_minor: number; target_category: string | null; target_destination: string | null; target_occurred_on: string; target_description: string; target_notes?: string; target_reference?: string }; Returns: string };
      financial_monthly_summary: { Args: { target_workspace: string; target_month: string; target_currency: string }; Returns: { total_income_minor: number; total_expense_minor: number }[] };
      create_budget: { Args: { target_workspace: string; request_key: string; target_name: string; target_category: string; target_amount_minor: number; target_currency: string; target_period: "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "custom"; target_starts_on: string; target_ends_on?: string | null }; Returns: string };
      budget_current_progress: { Args: { target_workspace: string; target_date: string }; Returns: { budget_id: string; name: string; category_id: string; category_name: string; amount_minor: number; currency: string; period: "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "custom"; period_starts_on: string; period_ends_on: string; spent_minor: number }[] };
      financial_budget_progress: { Args: { target_workspace: string; target_start: string; target_end: string; target_currency: string }; Returns: { budget_id: string; budget_name: string; category_id: string; category_name: string; category_color: string; allocated_minor: number; spent_minor: number; currency: string }[] };
      create_savings_goal: { Args: { target_workspace: string; request_key: string; target_title: string; target_description: string; target_amount_minor: number; target_currency: string; target_account: string; target_deadline?: string | null }; Returns: string };
      create_savings_goal_plan: { Args: { target_workspace: string; request_key: string; target_title: string; target_description: string; target_amount_minor: number; target_currency: string; target_account: string; target_deadline: string | null; target_frequency: "weekly" | "monthly" }; Returns: string };
      record_savings_contribution: { Args: { target_workspace: string; request_key: string; target_goal: string; source_account: string; target_amount_minor: number; target_contributed_on: string; target_note?: string }; Returns: string };
      create_debt: { Args: { target_workspace: string; request_key: string; target_name: string; target_counterparty: string; target_direction: "payable" | "receivable"; target_amount_minor: number; target_currency: string; target_interest_rate: number; target_starts_on: string; target_due_on: string | null; target_notes?: string }; Returns: string };
      record_debt_payment: { Args: { target_workspace: string; request_key: string; target_debt: string; source_account: string; target_principal_minor: number; target_interest_minor: number; target_interest_category: string | null; target_paid_on: string; target_note?: string }; Returns: string };
      save_review: { Args: { target_workspace: string; target_review_type: string; target_period_start: string; target_period_end: string; answer_accomplishments: string; answer_biggest_achievement: string; answer_goals_progress: string; answer_struggles: string; answer_lessons_learned: string; answer_improvements: string; answer_next_priorities: string }; Returns: string };
      reverse_financial_transaction: { Args: { target_workspace: string; target_transaction: string; target_request_key: string; target_occurred_on: string; target_notes?: string }; Returns: string };
      financial_cashflow_by_month: { Args: { target_workspace: string; target_year: number; target_currency: string }; Returns: { month_start: string; income_minor: number; expense_minor: number; net_minor: number }[] };
      financial_spending_by_category: { Args: { target_workspace: string; target_start: string; target_end: string; target_currency: string }; Returns: { category_id: string; category_name: string; color: string; category_type: "income" | "expense"; amount_minor: number }[] };
    };
    Enums: {
      workspace_role: "owner" | "member";
      annual_plan_status: "draft" | "active" | "completed" | "archived";
      goal_measurement_type: "numeric" | "milestone" | "binary" | "habit" | "qualitative";
      goal_status: "not_started" | "in_progress" | "completed" | "on_hold" | "cancelled";
      goal_priority: "low" | "medium" | "high" | "critical";
      milestone_status: "not_started" | "in_progress" | "completed" | "on_hold";
      task_status: "todo" | "in_progress" | "completed" | "cancelled";
      habit_frequency: "daily" | "weekly" | "custom";
      financial_category_type: "income" | "expense";
      financial_account_type: "cash" | "bank" | "mobile_wallet" | "savings" | "other";
      financial_transaction_type: "income" | "expense" | "transfer";
      budget_period: "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "custom";
      debt_direction: "payable" | "receivable";
    };
    CompositeTypes: Record<never, never>;
  };
};
