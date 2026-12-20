/**
 * Написано вручну на основі supabase/migrations/0001..0011 — не було
 * можливості прогнати `supabase gen types typescript --project-id ...`
 * (немає ні пароля прямого підключення до БД, ні Supabase access token,
 * ні браузера для `supabase login` в цьому середовищі). Раніше тут була
 * заглушка `Record<string, {Row:any,...}>`, з якою `next dev` працював
 * (dev-режим не падає на помилках типів), але справжній `next build`
 * (те, що ганяє Vercel) падав з "Property X does not exist on type
 * 'never'" на кожному .select() — узагальнений Record-тип ламає
 * внутрішній generic-ланцюжок supabase-js, який виводить Row за
 * буквальною назвою таблиці.
 *
 * Якщо схема зміниться — онови цей файл вручну (або прожени
 * `pnpm db:types`, якщо колись з'явиться доступ до `supabase login`/
 * прямого підключення — команда вже є в package.json, просто зараз
 * непридатна в цьому середовищі).
 *
 * `__InternalSupabase` — службове поле, яке з певної версії додає сам
 * генератор Supabase; новіші @supabase/ssr/@supabase/supabase-js (тут:
 * 2.112.x) вимагають його в типі Database для коректного виведення
 * SchemaName-дженеріка — без нього весь ланцюжок виведення типів
 * ламається так само, як зі старою заглушкою (усе стає 'never').
 * PostgrestVersion лише вмикає/вимикає пару нішевих фіч типізації
 * (spread-embed у .select(), maxAffected) — код їх не використовує,
 * конкретне значення не критичне.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

// Enum-подібні текстові колонки з check-обмеженням у БД — літеральні union
// замість голого string, інакше компоненти, які звужують за конкретними
// значеннями (напр. SlotsEditor за kind: "photo"|"text"), не приймають Row.
type ClassStatus = "pending" | "active" | "archived";
type ClassKind = "school" | "kindergarten";
type PhotoFileType =
  | "jpeg"
  | "cr2"
  | "cr3"
  | "nef"
  | "nrw"
  | "arw"
  | "sr2"
  | "raf"
  | "orf"
  | "rw2"
  | "pef"
  | "srw"
  | "x3f"
  | "dng";
type PhotoCategory = string; // ключ із photo_categories (0018)
type PhotoFileKind = "jpeg" | "raw";
type OrderStatus = "not_ordered" | "ordered" | "partially_paid" | "paid" | "free";
type SlotKind = "photo" | "text";
type SlotFilledBy = "admin" | "student";

// Relationships — реальні FK з migrations/*.sql, потрібні postgrest-js, щоб
// правильно вивести тип для embedded-select'ів (напр. .select("*, classes(name)")) —
// порожній масив ламає лише ЦЕ (SelectQueryError), не базові Row/Insert/Update,
// тому виявилось не одразу. foreignKeyName — за стандартною postgres-конвенцією
// {таблиця}_{колонка}_fkey (жодного разу не задавались вручну в жодній міграції).

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: string;
  };
  public: {
    Tables: {
      schools: {
        Row: { id: string; name: string; created_at: string };
        Insert: { id?: string; name: string; created_at?: string };
        Update: { id?: string; name?: string; created_at?: string };
        Relationships: [];
      };
      album_types: {
        Row: {
          id: string;
          name: string;
          page_count: number | null;
          folder_template: Json;
          created_at: string;
          price: number | null;
          cost_price: number | null;
          category: string | null;
          sort_order: number;
          base_description: string | null;
          links_intro: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          page_count?: number | null;
          folder_template?: Json;
          created_at?: string;
          price?: number | null;
          cost_price?: number | null;
          category?: string | null;
          sort_order?: number;
          base_description?: string | null;
          links_intro?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          page_count?: number | null;
          folder_template?: Json;
          created_at?: string;
          price?: number | null;
          cost_price?: number | null;
          category?: string | null;
          sort_order?: number;
          base_description?: string | null;
          links_intro?: string | null;
        };
        Relationships: [];
      };
      album_options: {
        Row: { id: string; category: string | null; name: string; price: number | null; sort_order: number; created_at: string };
        Insert: { id?: string; category?: string | null; name: string; price?: number | null; sort_order?: number; created_at?: string };
        Update: { id?: string; category?: string | null; name?: string; price?: number | null; sort_order?: number; created_at?: string };
        Relationships: [];
      };
      app_secrets: {
        Row: { key: string; value: string; updated_at: string };
        Insert: { key: string; value: string; updated_at?: string };
        Update: { key?: string; value?: string; updated_at?: string };
        Relationships: [];
      };
      b2_pending_deletes: {
        Row: { path: string; created_at: string };
        Insert: { path: string; created_at?: string };
        Update: { path?: string; created_at?: string };
        Relationships: [];
      };
      gallery_revisions: {
        Row: { class_id: string; rev: number };
        Insert: { class_id: string; rev?: number };
        Update: { class_id?: string; rev?: number };
        Relationships: [];
      };
      photo_comments: {
        Row: { id: string; student_id: string; photo_id: string; comment: string; created_at: string; updated_at: string };
        Insert: { id?: string; student_id: string; photo_id: string; comment: string; created_at?: string; updated_at?: string };
        Update: { id?: string; student_id?: string; photo_id?: string; comment?: string; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      album_variants: {
        Row: { id: string; album_type_id: string; name: string; description: string | null; price: number; promote: boolean; enabled: boolean; image_path: string | null; sort_order: number; created_at: string };
        Insert: { id?: string; album_type_id: string; name: string; description?: string | null; price?: number; promote?: boolean; enabled?: boolean; image_path?: string | null; sort_order?: number; created_at?: string };
        Update: { id?: string; album_type_id?: string; name?: string; description?: string | null; price?: number; promote?: boolean; enabled?: boolean; image_path?: string | null; sort_order?: number; created_at?: string };
        Relationships: [];
      };
      album_variant_slots: {
        Row: { variant_id: string; slot_id: string; photo_count: number };
        Insert: { variant_id: string; slot_id: string; photo_count: number };
        Update: { variant_id?: string; slot_id?: string; photo_count?: number };
        Relationships: [];
      };
      photo_faces: {
        Row: { id: string; photo_id: string; class_id: string; face_index: number; box: number[]; score: number; embedding: number[] };
        Insert: { id?: string; photo_id: string; class_id: string; face_index: number; box: number[]; score: number; embedding: number[] };
        Update: { id?: string; photo_id?: string; class_id?: string; face_index?: number; box?: number[]; score?: number; embedding?: number[] };
        Relationships: [];
      };
      photo_categories: {
        Row: { key: string; label: string; sort_order: number; hidden_from_parents: boolean; is_system: boolean; created_at: string; auto_faces: "single" | "multi" | null };
        Insert: { key: string; label: string; sort_order?: number; hidden_from_parents?: boolean; is_system?: boolean; created_at?: string };
        Update: { key?: string; label?: string; sort_order?: number; hidden_from_parents?: boolean; is_system?: boolean; created_at?: string; auto_faces?: "single" | "multi" | null };
        Relationships: [];
      };
      album_small_run_markups: {
        Row: { id: string; min_albums: number | null; max_albums: number | null; surcharge: number; sort_order: number; created_at: string };
        Insert: { id?: string; min_albums?: number | null; max_albums?: number | null; surcharge: number; sort_order?: number; created_at?: string };
        Update: { id?: string; min_albums?: number | null; max_albums?: number | null; surcharge?: number; sort_order?: number; created_at?: string };
        Relationships: [];
      };
      classes: {
        Row: {
          id: string;
          school_id: string;
          album_type_id: string | null;
          name: string;
          referral_code: string;
          status: ClassStatus;
          created_at: string;
          shoot_date: string | null;
          slot_start: string | null;
          slot_end: string | null;
          slot_interval_min: number;
          parent_editing_enabled: boolean;
          parent_gallery_enabled: boolean;
          crm_hidden_columns: string[];
          phone_check_enabled: boolean;
          parent_download_enabled: boolean;
          parent_child_photos_enabled: boolean;
          price_surcharge: number;
          questions: Json;
          time_groups: Json;
          kind: ClassKind;
        };
        Insert: {
          id?: string;
          school_id: string;
          album_type_id?: string | null;
          name: string;
          referral_code: string;
          status?: ClassStatus;
          created_at?: string;
          shoot_date?: string | null;
          slot_start?: string | null;
          slot_end?: string | null;
          slot_interval_min?: number;
          parent_editing_enabled?: boolean;
          parent_gallery_enabled?: boolean;
          crm_hidden_columns?: string[];
          phone_check_enabled?: boolean;
          parent_download_enabled?: boolean;
          parent_child_photos_enabled?: boolean;
          price_surcharge?: number;
          questions?: Json;
          time_groups?: Json;
          kind?: ClassKind;
        };
        Update: {
          id?: string;
          school_id?: string;
          album_type_id?: string | null;
          name?: string;
          referral_code?: string;
          status?: ClassStatus;
          created_at?: string;
          shoot_date?: string | null;
          slot_start?: string | null;
          slot_end?: string | null;
          slot_interval_min?: number;
          parent_editing_enabled?: boolean;
          parent_gallery_enabled?: boolean;
          crm_hidden_columns?: string[];
          phone_check_enabled?: boolean;
          parent_download_enabled?: boolean;
          parent_child_photos_enabled?: boolean;
          price_surcharge?: number;
          questions?: Json;
          time_groups?: Json;
          kind?: ClassKind;
        };
        Relationships: [
          { foreignKeyName: "classes_school_id_fkey"; columns: ["school_id"]; isOneToOne: false; referencedRelation: "schools"; referencedColumns: ["id"] },
          { foreignKeyName: "classes_album_type_id_fkey"; columns: ["album_type_id"]; isOneToOne: false; referencedRelation: "album_types"; referencedColumns: ["id"] }
        ];
      };
      student_options: {
        Row: { id: string; student_id: string; option_id: string; quantity: number; unit_price: number | null; created_at: string };
        Insert: { id?: string; student_id: string; option_id: string; quantity?: number; unit_price?: number | null; created_at?: string };
        Update: { id?: string; student_id?: string; option_id?: string; quantity?: number; unit_price?: number | null; created_at?: string };
        Relationships: [
          {
            foreignKeyName: "student_options_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "student_options_option_id_fkey";
            columns: ["option_id"];
            isOneToOne: false;
            referencedRelation: "album_options";
            referencedColumns: ["id"];
          },
        ];
      };
      student_answers: {
        Row: { student_id: string; question_key: string; answer: string; updated_at: string };
        Insert: { student_id: string; question_key: string; answer?: string; updated_at?: string };
        Update: { student_id?: string; question_key?: string; answer?: string; updated_at?: string };
        Relationships: [
          {
            foreignKeyName: "student_answers_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      students: {
        Row: {
          id: string;
          class_id: string;
          first_name: string;
          last_name: string;
          session_token: string | null;
          session_expires_at: string | null;
          created_at: string;
          is_staff: boolean;
          order_status: OrderStatus;
          order_amount: number | null;
          ordered_at: string | null;
          paid_at: string | null;
          paid_amount: number;
          staff_role: string | null;
          selection_confirmed_at: string | null;
          edit_until: string | null;
          phone: string | null;
          phone_fail_count: number;
          phone_fail_at: string | null;
          face_search_consent_at: string | null;
          album_variant_id: string | null;
          first_login_at: string | null;
          access_token: string;
          shoot_time: string | null;
          deposit_amount: number | null;
          extra_payment_amount: number | null;
        };
        Insert: {
          id?: string;
          class_id: string;
          first_name: string;
          last_name: string;
          session_token?: string | null;
          session_expires_at?: string | null;
          created_at?: string;
          is_staff?: boolean;
          order_status?: OrderStatus;
          order_amount?: number | null;
          ordered_at?: string | null;
          paid_at?: string | null;
          paid_amount?: number;
          staff_role?: string | null;
          selection_confirmed_at?: string | null;
          edit_until?: string | null;
          phone?: string | null;
          phone_fail_count?: number;
          phone_fail_at?: string | null;
          face_search_consent_at?: string | null;
          album_variant_id?: string | null;
          first_login_at?: string | null;
          access_token?: string;
          shoot_time?: string | null;
          deposit_amount?: number | null;
          extra_payment_amount?: number | null;
        };
        Update: {
          id?: string;
          class_id?: string;
          first_name?: string;
          last_name?: string;
          session_token?: string | null;
          session_expires_at?: string | null;
          created_at?: string;
          is_staff?: boolean;
          order_status?: OrderStatus;
          order_amount?: number | null;
          ordered_at?: string | null;
          paid_at?: string | null;
          paid_amount?: number;
          staff_role?: string | null;
          selection_confirmed_at?: string | null;
          edit_until?: string | null;
          phone?: string | null;
          phone_fail_count?: number;
          phone_fail_at?: string | null;
          face_search_consent_at?: string | null;
          album_variant_id?: string | null;
          first_login_at?: string | null;
          access_token?: string;
          shoot_time?: string | null;
          deposit_amount?: number | null;
          extra_payment_amount?: number | null;
        };
        Relationships: [
          { foreignKeyName: "students_class_id_fkey"; columns: ["class_id"]; isOneToOne: false; referencedRelation: "classes"; referencedColumns: ["id"] },
          { foreignKeyName: "students_album_variant_id_fkey"; columns: ["album_variant_id"]; isOneToOne: false; referencedRelation: "album_variants"; referencedColumns: ["id"] }
        ];
      };
      photos: {
        Row: {
          id: string;
          class_id: string;
          storage_path: string;
          filename: string;
          file_type: PhotoFileType;
          category: PhotoCategory;
          student_id: string | null;
          uploaded_at: string;
          file_kind: PhotoFileKind;
          face_count: number | null;
          faces_analyzed_at: string | null;
          faces_sorted_at: string | null;
          storage_backend: string;
          moved_to_b2_at: string | null;
        };
        Insert: {
          id?: string;
          class_id: string;
          storage_path: string;
          filename: string;
          file_type?: PhotoFileType;
          category?: PhotoCategory;
          student_id?: string | null;
          uploaded_at?: string;
          face_count?: number | null;
          faces_analyzed_at?: string | null;
          faces_sorted_at?: string | null;
          storage_backend?: string;
          moved_to_b2_at?: string | null;
          file_kind?: PhotoFileKind;
        };
        Update: {
          id?: string;
          class_id?: string;
          storage_path?: string;
          filename?: string;
          file_type?: PhotoFileType;
          category?: PhotoCategory;
          student_id?: string | null;
          uploaded_at?: string;
          face_count?: number | null;
          faces_analyzed_at?: string | null;
          faces_sorted_at?: string | null;
          storage_backend?: string;
          moved_to_b2_at?: string | null;
          file_kind?: PhotoFileKind;
        };
        Relationships: [
          { foreignKeyName: "photos_class_id_fkey"; columns: ["class_id"]; isOneToOne: false; referencedRelation: "classes"; referencedColumns: ["id"] },
          { foreignKeyName: "photos_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] }
        ];
      };
      favorites: {
        Row: { id: string; student_id: string; photo_id: string; created_at: string };
        Insert: { id?: string; student_id: string; photo_id: string; created_at?: string };
        Update: { id?: string; student_id?: string; photo_id?: string; created_at?: string };
        Relationships: [
          { foreignKeyName: "favorites_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
          { foreignKeyName: "favorites_photo_id_fkey"; columns: ["photo_id"]; isOneToOne: false; referencedRelation: "photos"; referencedColumns: ["id"] }
        ];
      };
      album_selections: {
        Row: { id: string; student_id: string; photo_id: string; created_at: string };
        Insert: { id?: string; student_id: string; photo_id: string; created_at?: string };
        Update: { id?: string; student_id?: string; photo_id?: string; created_at?: string };
        Relationships: [
          { foreignKeyName: "album_selections_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
          { foreignKeyName: "album_selections_photo_id_fkey"; columns: ["photo_id"]; isOneToOne: false; referencedRelation: "photos"; referencedColumns: ["id"] }
        ];
      };
      mom_links: {
        Row: {
          id: string;
          class_id: string;
          token: string;
          expires_at: string;
          is_active: boolean;
          created_at: string;
          expiring_soon_notified_at: string | null;
          expired_notified_at: string | null;
        };
        Insert: {
          id?: string;
          class_id: string;
          token: string;
          expires_at: string;
          is_active?: boolean;
          created_at?: string;
          expiring_soon_notified_at?: string | null;
          expired_notified_at?: string | null;
        };
        Update: {
          id?: string;
          class_id?: string;
          token?: string;
          expires_at?: string;
          is_active?: boolean;
          created_at?: string;
          expiring_soon_notified_at?: string | null;
          expired_notified_at?: string | null;
        };
        Relationships: [
          { foreignKeyName: "mom_links_class_id_fkey"; columns: ["class_id"]; isOneToOne: false; referencedRelation: "classes"; referencedColumns: ["id"] }
        ];
      };
      global_settings: {
        Row: {
          id: boolean;
          mom_links_globally_disabled: boolean;
          updated_at: string;
          push_mom_link_checks_enabled: boolean;
          nav_labels: unknown;
          finance_confirmed_as_paid: boolean;
        };
        Insert: {
          id?: boolean;
          mom_links_globally_disabled?: boolean;
          updated_at?: string;
          push_mom_link_checks_enabled?: boolean;
          nav_labels?: unknown;
          finance_confirmed_as_paid?: boolean;
        };
        Update: {
          id?: boolean;
          mom_links_globally_disabled?: boolean;
          updated_at?: string;
          push_mom_link_checks_enabled?: boolean;
          nav_labels?: unknown;
          finance_confirmed_as_paid?: boolean;
        };
        Relationships: [];
      };
      admin_users: {
        Row: { id: string; full_name: string | null; created_at: string; role_id: string; hidden_blocks: string[] };
        Insert: { id: string; full_name?: string | null; created_at?: string; role_id: string; hidden_blocks?: string[] };
        Update: { id?: string; full_name?: string | null; created_at?: string; role_id?: string; hidden_blocks?: string[] };
        // id -> auth.users(id) навмисно не включено — інша схема (auth, не
        // public), postgrest-js embed-резолюція її й так не використовує.
        Relationships: [
          { foreignKeyName: "admin_users_role_id_fkey"; columns: ["role_id"]; isOneToOne: false; referencedRelation: "admin_roles"; referencedColumns: ["id"] }
        ];
      };
      album_type_slots: {
        Row: {
          id: string;
          album_type_id: string;
          key: string;
          label: string;
          kind: SlotKind;
          max_photos: number;
          filled_by: SlotFilledBy;
          sort_order: number;
          position_labels: string[];
          photo_categories: string[];
          created_at: string;
        };
        Insert: {
          id?: string;
          album_type_id: string;
          key: string;
          label: string;
          kind: SlotKind;
          max_photos?: number;
          filled_by?: SlotFilledBy;
          sort_order?: number;
          position_labels?: string[];
          photo_categories?: string[];
          created_at?: string;
        };
        Update: {
          id?: string;
          album_type_id?: string;
          key?: string;
          label?: string;
          kind?: SlotKind;
          max_photos?: number;
          filled_by?: SlotFilledBy;
          sort_order?: number;
          position_labels?: string[];
          photo_categories?: string[];
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: "album_type_slots_album_type_id_fkey"; columns: ["album_type_id"]; isOneToOne: false; referencedRelation: "album_types"; referencedColumns: ["id"] }
        ];
      };
      student_slot_photos: {
        Row: {
          id: string;
          student_id: string;
          slot_id: string;
          photo_id: string;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          student_id: string;
          slot_id: string;
          photo_id: string;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          student_id?: string;
          slot_id?: string;
          photo_id?: string;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: "student_slot_photos_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
          { foreignKeyName: "student_slot_photos_slot_id_fkey"; columns: ["slot_id"]; isOneToOne: false; referencedRelation: "album_type_slots"; referencedColumns: ["id"] },
          { foreignKeyName: "student_slot_photos_photo_id_fkey"; columns: ["photo_id"]; isOneToOne: false; referencedRelation: "photos"; referencedColumns: ["id"] }
        ];
      };
      student_slot_answers: {
        Row: { id: string; student_id: string; slot_id: string; answer: string; updated_at: string };
        Insert: { id?: string; student_id: string; slot_id: string; answer?: string; updated_at?: string };
        Update: { id?: string; student_id?: string; slot_id?: string; answer?: string; updated_at?: string };
        Relationships: [
          { foreignKeyName: "student_slot_answers_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
          { foreignKeyName: "student_slot_answers_slot_id_fkey"; columns: ["slot_id"]; isOneToOne: false; referencedRelation: "album_type_slots"; referencedColumns: ["id"] }
        ];
      };
      admin_roles: {
        Row: { id: string; name: string; tab_keys: string[]; is_owner: boolean; created_at: string };
        Insert: { id?: string; name: string; tab_keys?: string[]; is_owner?: boolean; created_at?: string };
        Update: { id?: string; name?: string; tab_keys?: string[]; is_owner?: boolean; created_at?: string };
        Relationships: [];
      };
      push_subscriptions: {
        Row: { id: string; admin_id: string; endpoint: string; p256dh: string; auth: string; created_at: string };
        Insert: {
          id?: string;
          admin_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          admin_id?: string;
          endpoint?: string;
          p256dh?: string;
          auth?: string;
          created_at?: string;
        };
        Relationships: [
          { foreignKeyName: "push_subscriptions_admin_id_fkey"; columns: ["admin_id"]; isOneToOne: false; referencedRelation: "admin_users"; referencedColumns: ["id"] }
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
