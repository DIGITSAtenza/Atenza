import { supabase } from '../../lib/supabase'
import type { Notification } from '../../lib/types'

export type NotificationView = 'all' | 'unread' | 'reminders'
export type ReadTarget = 'all' | readonly number[]

export function notificationSource(userId: number, orgId: number) {
  const scope = { user_id: userId, org_id: orgId }

  return {
    async count() {
      const { count, error } = await supabase.from('notifications')
        .select('id', { count: 'exact', head: true }).match(scope).eq('is_read', 0)
      if (error) { throw error }
      if (count === null) { throw new Error('Unread count unavailable') }
      return count
    },

    async list(view: NotificationView) {
      const query = supabase.from('notifications')
        .select('id,user_id,type,title,message,link,is_read,created_at').match(scope)
      if (view !== 'all') { query.eq('is_read', 0) }
      if (view === 'reminders') { query.eq('type', 'event') }
      const { data, error } = await query.order('created_at', { ascending: false })
        .order('id', { ascending: false }).limit(view === 'reminders' ? 5 : 30)
        .returns<Notification[]>()
      if (error) { throw error }
      return data
    },

    async markRead(target: ReadTarget) {
      if (target !== 'all' && !target.length) { return 0 }
      const query = supabase.from('notifications')
        .update({ is_read: 1 }, { count: 'exact' }).match(scope).eq('is_read', 0)
      if (target !== 'all') { query.eq('type', 'event').in('id', target) }
      const { count, error } = await query
      if (error) { throw error }
      return count
    },
  }
}

export type NotificationSource = ReturnType<typeof notificationSource>
