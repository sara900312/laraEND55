import { supabase } from '@/integrations/supabase/client';

interface NotificationEntry {
  id: string;
  recipient_id: string;
  recipient_type: 'store' | 'admin' | 'customer';
  title: string;
  message: string;
  order_id?: string;
  type: string;
  created_at: string;
}

interface PendingNotification {
  recipient_id: string;
  recipient_type: 'store' | 'admin' | 'customer';
  title: string;
  message: string;
  order_id?: string;
  type: string;
}

export class CentralNotificationManager {
  private static instance: CentralNotificationManager;
  private recentNotifications: Set<string> = new Set();
  private readonly CACHE_DURATION = 5 * 60 * 1000; // 5 دقائق

  static getInstance(): CentralNotificationManager {
    if (!CentralNotificationManager.instance) {
      CentralNotificationManager.instance = new CentralNotificationManager();
    }
    return CentralNotificationManager.instance;
  }

  /**
   * إنشاء إشعار مع فحص التكرار
   */
  async createNotification(notification: PendingNotification): Promise<boolean> {
    // إنشاء مفتاح فريد للإشعار
    const notificationKey = this.generateNotificationKey(notification);
    
    // فحص التكرار في الذاكرة المؤقتة
    if (this.recentNotifications.has(notificationKey)) {
      console.log('🚫 Duplicate notification prevented:', notificationKey);
      return false;
    }

    try {
      // فحص التكرار في قاعدة البيانات (آخر 10 دقائق)
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      
      const { data: existingNotifications, error: checkError } = await supabase
        .from('notifications')
        .select('id')
        .eq('recipient_id', notification.recipient_id)
        .eq('recipient_type', notification.recipient_type)
        .eq('title', notification.title)
        .eq('message', notification.message)
        .gte('created_at', tenMinutesAgo)
        .limit(1);

      if (checkError) {
        console.error('❌ Error checking for duplicate notifications:', checkError);
        // المتابعة رغم الخطأ لضمان عدم فقدان الإشعارات المهمة
      }

      if (existingNotifications && existingNotifications.length > 0) {
        console.log('🚫 Duplicate notification found in database, skipping');
        this.addToCache(notificationKey);
        return false;
      }

      // إدراج الإشعار الجديد
      const { data, error } = await supabase
        .from('notifications')
        .insert({
          recipient_id: notification.recipient_id,
          recipient_type: notification.recipient_type,
          title: notification.title,
          message: notification.message,
          order_id: notification.order_id,
          type: notification.type,
          read: false,
          sent: false
        })
        .select()
        .single();

      if (error) {
        console.error('❌ Error creating notification:', error);
        return false;
      }

      if (data) {
        console.log('✅ Notification created successfully:', data.id);
        this.addToCache(notificationKey);
        return true;
      }

      return false;

    } catch (error) {
      console.error('❌ Exception in createNotification:', error);
      return false;
    }
  }

  /**
   * إنشاء مفتاح فريد للإشعار
   */
  private generateNotificationKey(notification: PendingNotification): string {
    const keyParts = [
      notification.recipient_type,
      notification.recipient_id,
      notification.title,
      notification.message.substring(0, 50), // أول 50 حرف من الرسالة
      notification.order_id || 'no-order'
    ];
    
    return keyParts.join('|');
  }

  /**
   * إضافة المفتاح للذاكرة المؤقتة
   */
  private addToCache(key: string): void {
    this.recentNotifications.add(key);
    
    // إزالة المفتاح بعد المدة المحددة
    setTimeout(() => {
      this.recentNotifications.delete(key);
    }, this.CACHE_DURATION);
  }

  /**
   * تنظيف الذاكرة المؤقتة
   */
  clearCache(): void {
    this.recentNotifications.clear();
    console.log('🧹 Notification cache cleared');
  }

  /**
   * الحصول على حالة الذاكرة المؤقتة
   */
  getCacheStatus(): { size: number; keys: string[] } {
    return {
      size: this.recentNotifications.size,
      keys: Array.from(this.recentNotifications)
    };
  }

  /**
   * إرسال إشعار للمتجر مع فحص التكرار
   */
  async notifyStore(
    storeId: string,
    title: string,
    message: string,
    orderId?: string,
    type: string = 'order_assigned'
  ): Promise<boolean> {
    return await this.createNotification({
      recipient_id: storeId,
      recipient_type: 'store',
      title,
      message,
      order_id: orderId,
      type
    });
  }

  /**
   * إرسال إشعار للأدمن مع فحص التكرار
   */
  async notifyAdmin(
    title: string,
    message: string,
    orderId?: string,
    type: string = 'new_order'
  ): Promise<boolean> {
    return await this.createNotification({
      recipient_id: 'admin',
      recipient_type: 'admin',
      title,
      message,
      order_id: orderId,
      type
    });
  }

  /**
   * إرسال إشعار للعميل مع فحص التكرار
   */
  async notifyCustomer(
    customerId: string,
    title: string,
    message: string,
    orderId?: string,
    type: string = 'order_update'
  ): Promise<boolean> {
    return await this.createNotification({
      recipient_id: customerId,
      recipient_type: 'customer',
      title,
      message,
      order_id: orderId,
      type
    });
  }
}

// إنشاء instance مشترك
export const centralNotificationManager = CentralNotificationManager.getInstance();

export default centralNotificationManager;
