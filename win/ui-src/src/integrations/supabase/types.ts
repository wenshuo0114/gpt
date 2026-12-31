export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      credit_ledger: {
        Row: {
          amount_usd_cents: number | null
          created_at: string
          delta_chars: number
          id: string
          reason: string
          stripe_event_id: string | null
          user_id: string
        }
        Insert: {
          amount_usd_cents?: number | null
          created_at?: string
          delta_chars: number
          id?: string
          reason: string
          stripe_event_id?: string | null
          user_id: string
        }
        Update: {
          amount_usd_cents?: number | null
          created_at?: string
          delta_chars?: number
          id?: string
          reason?: string
          stripe_event_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_ledger_stripe_event_id_fkey"
            columns: ["stripe_event_id"]
            isOneToOne: true
            referencedRelation: "stripe_events"
            referencedColumns: ["event_id"]
          },
        ]
      }
      sso_exchange_codes: {
        Row: {
          client_name: string
          code_hash: string
          consumed_at: string | null
          consumed_ip: string | null
          created_at: string
          expires_at: string
          id: string
          user_email: string
          user_id: string
        }
        Insert: {
          client_name?: string
          code_hash: string
          consumed_at?: string | null
          consumed_ip?: string | null
          created_at?: string
          expires_at: string
          id?: string
          user_email: string
          user_id: string
        }
        Update: {
          client_name?: string
          code_hash?: string
          consumed_at?: string | null
          consumed_ip?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          user_email?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_orders: {
        Row: {
          amount_cents: number
          buyer_user_id: string
          character_amount: number
          created_at: string
          credited_at: string | null
          credited_event_id: string | null
          currency: string
          id: string
          owner_user_id: string
          paid_at: string | null
          plan_id: string
          provider: string
          provider_order_id: string | null
          status: string
        }
        Insert: {
          amount_cents: number
          buyer_user_id: string
          character_amount: number
          created_at?: string
          credited_at?: string | null
          credited_event_id?: string | null
          currency: string
          id?: string
          owner_user_id: string
          paid_at?: string | null
          plan_id: string
          provider: string
          provider_order_id?: string | null
          status?: string
        }
        Update: {
          amount_cents?: number
          buyer_user_id?: string
          character_amount?: number
          created_at?: string
          credited_at?: string | null
          credited_event_id?: string | null
          currency?: string
          id?: string
          owner_user_id?: string
          paid_at?: string | null
          plan_id?: string
          provider?: string
          provider_order_id?: string | null
          status?: string
        }
        Relationships: []
      }
      stripe_events: {
        Row: {
          body_sha256: string | null
          event_id: string
          last_error_code: string | null
          payload: Json
          processed_at: string | null
          processing_status: string
          received_at: string
          retry_count: number
          type: string
        }
        Insert: {
          body_sha256?: string | null
          event_id: string
          last_error_code?: string | null
          payload: Json
          processed_at?: string | null
          processing_status?: string
          received_at?: string
          retry_count?: number
          type: string
        }
        Update: {
          body_sha256?: string | null
          event_id?: string
          last_error_code?: string | null
          payload?: Json
          processed_at?: string | null
          processing_status?: string
          received_at?: string
          retry_count?: number
          type?: string
        }
        Relationships: []
      }
      translations: {
        Row: {
          created_at: string
          id: string
          source_lang: string | null
          source_text: string
          target_lang: string
          tone: string | null
          translated_text: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          source_lang?: string | null
          source_text: string
          target_lang: string
          tone?: string | null
          translated_text: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          source_lang?: string | null
          source_text?: string
          target_lang?: string
          tone?: string | null
          translated_text?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      process_stripe_credit: {
        Args: {
          p_amount_cents: number
          p_currency: string
          p_event_id: string
          p_event_type: string
          p_order_id: string
          p_provider_payment_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
