// Referenz fuer Supabase-Projekt "vos" (Stand 2026-11-30, Migrationen 0001-0004).
// Nur Referenz fuer Editor/TypeScript-Checks; das Projekt ist JavaScript.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      coach_clients: {
        Row: {
          client_id: string
          coach_id: string
          created_at: string
          status: string
        }
        Insert: {
          client_id: string
          coach_id: string
          created_at?: string
          status?: string
        }
        Update: {
          client_id?: string
          coach_id?: string
          created_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_clients_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_clients_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_anamnesis: {
        Row: {
          client_id: string
          data: Json
          goals: string | null
          medical: string | null
          restrictions: string | null
          updated_at: string
        }
        Insert: {
          client_id: string
          data?: Json
          goals?: string | null
          medical?: string | null
          restrictions?: string | null
          updated_at?: string
        }
        Update: {
          client_id?: string
          data?: Json
          goals?: string | null
          medical?: string | null
          restrictions?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_anamnesis_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "crm_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_clients: {
        Row: {
          created_at: string
          email: string | null
          fire_enrollment_id: string | null
          full_name: string
          id: string
          phone: string | null
          source: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          fire_enrollment_id?: string | null
          full_name: string
          id?: string
          phone?: string | null
          source?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          fire_enrollment_id?: string | null
          full_name?: string
          id?: string
          phone?: string | null
          source?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_clients_fire_enrollment_id_fkey"
            columns: ["fire_enrollment_id"]
            isOneToOne: false
            referencedRelation: "the_fire_enrollments"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_notes: {
        Row: {
          body: string
          client_id: string
          id: number
          kind: string
          occurred_at: string
        }
        Insert: {
          body: string
          client_id: string
          id?: never
          kind?: string
          occurred_at?: string
        }
        Update: {
          body?: string
          client_id?: string
          id?: never
          kind?: string
          occurred_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_notes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "crm_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          role: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          role?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      desk_workspace_links: {
        Row: {
          role: string
          vos_desk: string
          coach_workspace: string | null
        }
        Insert: {
          role: string
          vos_desk: string
          coach_workspace?: string | null
        }
        Update: {
          role?: string
          vos_desk?: string
          coach_workspace?: string | null
        }
        Relationships: []
      }
      the_fire_enrollments: {
        Row: {
          actual_start_date: string | null
          buyer_email: string
          calendly_booking_url: string | null
          calendly_event_uri: string | null
          created_at: string
          id: string
          paid_at: string
          participant_email: string | null
          payment_provider: string
          payment_reference: string
          purchase_kind: string
          redeemed_at: string | null
          scheduled_start_at: string | null
          stripe_promotion_code_id: string | null
          upgrade_expires_on: string | null
          upgrade_redeemed_at: string | null
          voucher_token_hash: string | null
        }
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

export type Profile = Database["public"]["Tables"]["profiles"]["Row"]
export type CoachClient = Database["public"]["Tables"]["coach_clients"]["Row"]
export type CrmClient = Database["public"]["Tables"]["crm_clients"]["Row"]
export type CrmAnamnesis = Database["public"]["Tables"]["crm_anamnesis"]["Row"]
export type CrmNote = Database["public"]["Tables"]["crm_notes"]["Row"]
