export interface NotificationTemplateContent {
  title: string;
  subject?: string;
  body: string;
}

export type OrderNotificationEventType =
  | 'ORDER_PLACED'
  | 'ORDER_CONFIRMED'
  | 'ORDER_PACKED'
  | 'ORDER_SHIPPED'
  | 'ORDER_OUT_FOR_DELIVERY'
  | 'ORDER_DELIVERED'
  | 'ORDER_CANCELLED';

export type PaymentNotificationEventType =
  'PAYMENT_SUCCESS' | 'PAYMENT_FAILED' | 'REFUND_PROCESSED';

export type QuotationNotificationEventType =
  'QUOTATION_SENT' | 'QUOTATION_ACCEPTED' | 'QUOTATION_DECLINED' | 'QUOTATION_EXPIRED';

export type ApprovalNotificationEventType =
  'SELLER_APPROVED' | 'SELLER_REJECTED' | 'TAILOR_APPROVED' | 'TAILOR_REJECTED';

export type NotificationEventType =
  | OrderNotificationEventType
  | PaymentNotificationEventType
  | QuotationNotificationEventType
  | ApprovalNotificationEventType;

export const NotificationTemplates = {
  order: {
    customerPlaced(params: { orderId: number; amountRupees: string }): NotificationTemplateContent {
      return {
        title: `Order #${params.orderId} Placed`,
        subject: `My Style Closet — Order #${params.orderId} Confirmed`,
        body: `Thank you! Your order #${params.orderId} for ₹${params.amountRupees} has been placed. We will notify you when it is packed.`,
      };
    },
    sellerPlaced(params: { orderId: number; shopName: string }): NotificationTemplateContent {
      return {
        title: `New Order #${params.orderId}`,
        subject: `New Order Received for ${params.shopName}`,
        body: `You received a new order #${params.orderId} for ${params.shopName}. Please confirm and pack the order.`,
      };
    },
    customerConfirmed(params: {
      orderId: number;
      sellerName?: string;
    }): NotificationTemplateContent {
      const seller = params.sellerName ? ` by ${params.sellerName}` : '';
      return {
        title: `Order #${params.orderId} Confirmed`,
        subject: `Order #${params.orderId} Confirmed${seller}`,
        body: `Great news! Your order #${params.orderId} has been confirmed${seller} and is being prepared.`,
      };
    },
    customerPacked(params: { orderId: number }): NotificationTemplateContent {
      return {
        title: `Order #${params.orderId} Packed`,
        subject: `Order #${params.orderId} Packed and Ready`,
        body: `Your order #${params.orderId} has been carefully packed and is waiting for courier pickup.`,
      };
    },
    customerShipped(params: {
      orderId: number;
      courier: string;
      trackingNo: string;
    }): NotificationTemplateContent {
      return {
        title: `Order #${params.orderId} Shipped`,
        subject: `Order #${params.orderId} Shipped via ${params.courier}`,
        body: `Your order #${params.orderId} has shipped with ${params.courier}. Tracking ID: ${params.trackingNo}.`,
      };
    },
    customerOutForDelivery(params: { orderId: number }): NotificationTemplateContent {
      return {
        title: `Order #${params.orderId} Out for Delivery`,
        subject: `Order #${params.orderId} is Out for Delivery Today`,
        body: `Your order #${params.orderId} is out for delivery! Our courier will deliver your package today.`,
      };
    },
    customerDelivered(params: { orderId: number }): NotificationTemplateContent {
      return {
        title: `Order #${params.orderId} Delivered`,
        subject: `Order #${params.orderId} Delivered — Please Review Your Purchase`,
        body: `Your order #${params.orderId} has been delivered. We hope you love it! Please rate and review your pieces to help local boutiques.`,
      };
    },
    customerCancelled(params: { orderId: number; reason?: string }): NotificationTemplateContent {
      const reasonText = params.reason ? ` Reason: ${params.reason}.` : '';
      return {
        title: `Order #${params.orderId} Cancelled`,
        subject: `Order #${params.orderId} Cancellation Notice`,
        body: `Your order #${params.orderId} has been cancelled.${reasonText} If prepaid, your refund is being initiated.`,
      };
    },
    sellerCancelled(params: { orderId: number; reason?: string }): NotificationTemplateContent {
      const reasonText = params.reason ? ` Reason: ${params.reason}.` : '';
      return {
        title: `Order #${params.orderId} Cancelled`,
        subject: `Order #${params.orderId} Was Cancelled`,
        body: `Order #${params.orderId} was cancelled.${reasonText} Inventory has been restored.`,
      };
    },
  },

  payment: {
    success(params: {
      orderId: number;
      amountRupees: string;
      ref: string;
    }): NotificationTemplateContent {
      return {
        title: 'Payment Successful',
        subject: `Payment Receipt for Order #${params.orderId}`,
        body: `Your payment of ₹${params.amountRupees} for order #${params.orderId} was successful. Transaction Ref: ${params.ref}.`,
      };
    },
    failed(params: {
      orderId: number;
      amountRupees: string;
      reason?: string;
    }): NotificationTemplateContent {
      const reasonText = params.reason ? ` Error: ${params.reason}.` : '';
      return {
        title: 'Payment Failed',
        subject: `Payment Attempt Failed for Order #${params.orderId}`,
        body: `Your payment of ₹${params.amountRupees} for order #${params.orderId} could not be processed.${reasonText} Please retry or choose another payment method.`,
      };
    },
    refundProcessed(params: {
      orderId: number;
      amountRupees: string;
      reason?: string;
    }): NotificationTemplateContent {
      const reasonText = params.reason ? ` for ${params.reason}` : '';
      return {
        title: 'Refund Processed',
        subject: `Refund Notice for Order #${params.orderId}`,
        body: `A refund of ₹${params.amountRupees}${reasonText} for order #${params.orderId} has been processed back to your original payment method.`,
      };
    },
  },

  quotation: {
    sent(params: {
      requestId: number;
      tailorName: string;
      priceRupees: string;
      days: number;
    }): NotificationTemplateContent {
      return {
        title: `Quotation Received for Request #${params.requestId}`,
        subject: `New Stitching Quotation from ${params.tailorName}`,
        body: `${params.tailorName} sent a quotation of ₹${params.priceRupees} (estimated completion in ${params.days} days) for your custom stitching request #${params.requestId}.`,
      };
    },
    accepted(params: {
      requestId: number;
      customerName: string;
      priceRupees: string;
    }): NotificationTemplateContent {
      return {
        title: `Quotation Accepted for Request #${params.requestId}`,
        subject: `Customer Accepted Quotation #${params.requestId}`,
        body: `${params.customerName} accepted your quotation of ₹${params.priceRupees} for stitching request #${params.requestId}. You may proceed once advance payment is verified.`,
      };
    },
    declined(params: { requestId: number }): NotificationTemplateContent {
      return {
        title: `Quotation Declined #${params.requestId}`,
        subject: `Quotation Declined for Stitching Request #${params.requestId}`,
        body: `The customer has declined the quotation for custom stitching request #${params.requestId}.`,
      };
    },
    expired(params: { requestId: number }): NotificationTemplateContent {
      return {
        title: `Quotation Expired #${params.requestId}`,
        subject: `Quotation Expired for Request #${params.requestId}`,
        body: `The quotation for custom stitching request #${params.requestId} has expired without response.`,
      };
    },
  },

  approval: {
    sellerApproved(params: { sellerName: string }): NotificationTemplateContent {
      return {
        title: 'Seller Application Approved',
        subject: 'Welcome to My Style Closet — Seller Approved',
        body: `Congratulations ${params.sellerName}! Your seller account has been approved. You can now setup your shop profile and list products.`,
      };
    },
    sellerRejected(params: { sellerName: string; reason?: string }): NotificationTemplateContent {
      const reasonText = params.reason ? ` Reason: ${params.reason}.` : '';
      return {
        title: 'Seller Application Update',
        subject: 'My Style Closet — Seller Application Status',
        body: `Dear ${params.sellerName}, your seller account application was not approved.${reasonText}`,
      };
    },
    tailorApproved(params: { tailorName: string }): NotificationTemplateContent {
      return {
        title: 'Tailor Profile Approved',
        subject: 'Welcome to My Style Closet Studio — Tailor Approved',
        body: `Congratulations ${params.tailorName}! Your tailor profile has been approved. You can now receive and quote on custom stitching requests.`,
      };
    },
    tailorRejected(params: { tailorName: string; reason?: string }): NotificationTemplateContent {
      const reasonText = params.reason ? ` Reason: ${params.reason}.` : '';
      return {
        title: 'Tailor Application Update',
        subject: 'My Style Closet — Tailor Profile Status',
        body: `Dear ${params.tailorName}, your tailor profile application was not approved.${reasonText}`,
      };
    },
  },
};
