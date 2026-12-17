import React, { useEffect, useState, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import adminService from '../services/admin.service';
import apiClient from '../../services/core/apiClient';
import TablePagination from '../../components/ui/TablePagination';
import {
  ShoppingBag, Clock, CheckCircle2, Truck, AlertCircle,
  Search, Filter, XCircle, RefreshCcw,
  IndianRupee, Calendar, Eye, PackageCheck, Phone as PhoneIcon, Check, Copy
} from 'lucide-react';
import { formatImageUrl, getProductImage, FALLBACK_FOIL_IMAGE } from '../../utils/api';
import DateFilterPopover from '../../components/ui/DateFilterPopover';
import { useAuth } from '../../contexts/AuthContext';



const isValidRefundReference = (ref) => /^[A-Za-z0-9_\-/ ]{6,64}$/.test(ref || '');

const STATUS_FLOW = {
  PENDING_PAYMENT: ['CANCELLED'],
  CONFIRMED: ['PACKAGING', 'CANCELLED'],
  PACKAGING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'FAILED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED', 'CANCELLED'],
  DELIVERED: [],
  FAILED: ['RETURNED', 'SHIPPED', 'CANCELLED'],
  RETURNED: [],
  CANCELLED: [],
  REFUNDED: [],
  // Legacy status support for compatibility
  PENDING: ['CONFIRMED', 'CANCELLED'],
  PROCESSING: ['CONFIRMED', 'CANCELLED'],
  PLACED: ['CONFIRMED', 'CANCELLED'],
  PACKED: ['SHIPPED', 'CANCELLED'],
  RETURN_REQUESTED: ['RETURN_APPROVED', 'RETURN_REJECTED'],
  RETURN_APPROVED: [],
  RETURN_REJECTED: [],
};

const statusConfigs = {
  PENDING: { color: 'text-amber-600', bg: 'bg-amber-50', icon: Clock },
  PENDING_PAYMENT: { color: 'text-rose-600', bg: 'bg-rose-50', icon: Clock },
  PLACED: { color: 'text-secondary', bg: 'bg-secondary-container', icon: ShoppingBag },
  CONFIRMED: { color: 'text-primary', bg: 'bg-primary/10', icon: CheckCircle2 },
  PACKAGING: { color: 'text-secondary', bg: 'bg-secondary-container', icon: PackageCheck },
  PACKED: { color: 'text-secondary', bg: 'bg-secondary-container', icon: PackageCheck },
  SHIPPED: { color: 'text-sky-600', bg: 'bg-sky-50', icon: Truck },
  IN_TRANSIT: { color: 'text-blue-600', bg: 'bg-blue-50', icon: Truck },
  OUT_FOR_DELIVERY: { color: 'text-orange-600', bg: 'bg-orange-50', icon: Truck },
  DELIVERED: { color: 'text-emerald-600', bg: 'bg-emerald-50', icon: CheckCircle2 },
  FAILED: { color: 'text-rose-600', bg: 'bg-rose-50', icon: XCircle },
  RETURNED: { color: 'text-purple-600', bg: 'bg-purple-50', icon: RefreshCcw },
  CANCELLED: { color: 'text-rose-600', bg: 'bg-rose-50', icon: XCircle },
  RETURN_REQUESTED: { color: 'text-orange-600', bg: 'bg-orange-50', icon: RefreshCcw },
  RETURN_APPROVED: { color: 'text-teal-600', bg: 'bg-teal-50', icon: CheckCircle2 },
  RETURN_REJECTED: { color: 'text-rose-600', bg: 'bg-rose-50', icon: AlertCircle },
  REFUNDED: { color: 'text-slate-600', bg: 'bg-slate-50', icon: IndianRupee },
  REFUND_PENDING: { color: 'text-sky-600', bg: 'bg-sky-50', icon: Clock },
  REFUND_FAILED: { color: 'text-rose-600', bg: 'bg-rose-50', icon: AlertCircle },
  RETURN_APPROVED_PENDING_SHIP: { color: 'text-teal-600', bg: 'bg-teal-50 border border-teal-100', icon: CheckCircle2 },
  SELF_SHIPPED: { color: 'text-indigo-600', bg: 'bg-indigo-50 border border-indigo-100', icon: Truck },
  RETURN_RECEIVED: { color: 'text-purple-600', bg: 'bg-purple-50 border border-purple-100', icon: CheckCircle2 },
};

const PAGE_SIZE = 15;
const uiStatus = (status) => (status || '').toUpperCase();
const isPaidStatus = (status) => {
  const s = String(status || '').toLowerCase();
  return ['paid', 'completed', 'refunded', 'refund_pending', 'refund_failed', 'paid via wallet'].includes(s) || s.includes('wallet') || s.includes('paid');
};
const STATUS_LABELS = {
  PENDING_PAYMENT: 'Payment Pending',
  PENDING: 'Placed',
  PROCESSING: 'Processing',
  PLACED: 'Placed',
  CONFIRMED: 'Confirmed',
  PACKAGING: 'Packed',
  PACKED: 'Packed',
  SHIPPED: 'Shipped',
  IN_TRANSIT: 'In Transit',
  OUT_FOR_DELIVERY: 'Out For Delivery',
  DELIVERED: 'Delivered',
  FAILED: 'Delivery Failed',
  RETURNED: 'Returned',
  CANCELLED: 'Cancelled',
  RETURN_REQUESTED: 'Return Requested',
  RETURN_APPROVED: 'Return Approved',
  RETURN_REJECTED: 'Return Rejected',
  REFUNDED: 'Refund Credited',
  REFUND_PENDING: 'Refund Initiated',
  REFUND_FAILED: 'Refund Failed',
  RETURN_APPROVED_PENDING_SHIP: 'Return Approved (Self-Ship Pending)',
  SELF_SHIPPED: 'Self-Shipped by Customer',
  RETURN_RECEIVED: 'Return Received',
};
const getDisplayStatus = (order) => {
  if (!order) return 'PENDING';
  const payStatus = String(order.payment_status || '').toLowerCase();
  const ordStatus = String(order.status || order.order_status || 'PENDING').toUpperCase();
  
  if (payStatus === 'refund_pending') return 'REFUND_PENDING';
  if (payStatus === 'refund_failed') return 'REFUND_FAILED';
  if (payStatus === 'refunded') return 'REFUNDED';
  
  if (ordStatus === 'RETURN_APPROVED') {
    const items = order.items || [];
    const hasReceived = items.some(i => i.return_status === 'RETURN_RECEIVED');
    const hasSelfShipped = items.some(i => i.return_status === 'SELF_SHIPPED');
    const hasApproved = items.some(i => i.return_status === 'RETURN_APPROVED');
    
    if (hasReceived) return 'RETURN_RECEIVED';
    if (hasSelfShipped) return 'SELF_SHIPPED';
    if (hasApproved) return 'RETURN_APPROVED_PENDING_SHIP';
  }
  
  return ordStatus;
};
const statusLabel = (status) => STATUS_LABELS[uiStatus(status)] || uiStatus(status).replace(/_/g, ' ');
const paymentMethodLabel = (order) => (String(order.payment_method || '').toLowerCase() === 'cod' ? 'COD' : 'Prepaid');
const paymentStatusLabel = (order) => {
  const value = String(order.payment_status || '').toLowerCase();
  const orderStatus = String(order.order_status || order.status || '').toLowerCase();
  if (orderStatus === 'overdue') return 'Expired';
  if (value === 'cash on delivery') return 'To Collect';
  if (value === 'paid' || value === 'completed') return 'Paid';
  if (value === 'refund_pending') return 'Refund Initiated';
  if (value === 'refund_failed') return 'Refund Failed';
  if (value === 'refunded') return 'Refund Credited';
  return value ? value.replace(/_/g, ' ') : 'Pending';
};

const patchOrderStatus = (order, status, extraData = {}) => {
  const next = uiStatus(status);
  const patched = {
    ...order,
    ...extraData,
    status: next,
    order_status: next.toLowerCase(),
    updated_at: new Date().toISOString(),
  };
  if (next === 'DELIVERED' && order.payment_method === 'cod' && extraData.mark_paid !== false) {
    patched.payment_status = 'Paid';
  }
  return patched;
};

const OrdersPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState(() => {
    const cached = adminService.getCached('/admin/orders', { page: 1, limit: PAGE_SIZE, search: '' });
    const items = (cached?.data?.items || []).map((order) => ({
      ...order,
      status: (order.order_status || '').toUpperCase(),
    }));
    return items;
  });
  const [loading, setLoading] = useState(() => {
    const cached = adminService.getCached('/admin/orders', { page: 1, limit: PAGE_SIZE, search: '' });
    return !cached;
  });
  const [filter, setFilter] = useState('ALL');
  const [copiedOrderId, setCopiedOrderId] = useState(null);
  const handleCopy = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedOrderId(text);
    setTimeout(() => setCopiedOrderId(null), 1500);
  };
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  // Debounce search input changes
  useEffect(() => {
    const handler = setTimeout(() => {
      setSearch(searchInput);
    }, 450); // 450ms debounce
    return () => clearTimeout(handler);
  }, [searchInput]);

  const [dateFilter, setDateFilter] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [total, setTotal] = useState(() => {
    const cached = adminService.getCached('/admin/orders', { page: 1, limit: PAGE_SIZE, search: '' });
    return cached?.data?.total || 0;
  });
  const [page, setPage] = useState(1);
  const [messageModal, setMessageModal] = useState(null);
  const [trackingModal, setTrackingModal] = useState(null);
  const [trackingForm, setTrackingForm] = useState({ carrier: 'India Post', tracking_id: '', expected_delivery_date: '', shipment_notes: '', custom_carrier: '' });

  const [courierFilter, setCourierFilter] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('');
  const [tempFilter, setTempFilter] = useState('ALL');
  const [tempCourierFilter, setTempCourierFilter] = useState('');
  const [tempPaymentStatusFilter, setTempPaymentStatusFilter] = useState('');
  const [tempPaymentMethodFilter, setTempPaymentMethodFilter] = useState('');
  const [tempDateFilter, setTempDateFilter] = useState(null);
  const [metrics, setMetrics] = useState(() => {
    const cached = adminService.getCached('/admin/analytics/summary');
    return cached?.data || null;
  });
  const [showFilters, setShowFilters] = useState(false);
  const [adminMessage, setAdminMessage] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState(null);
  const [selectedOrderForModal, setSelectedOrderForModal] = useState(null);
  const [pendingActionIds, setPendingActionIds] = useState(() => new Set());
  const [timeLeft, setTimeLeft] = useState(null);
  const skipNextLoadRef = React.useRef(false);
  const activeUpdatesRef = React.useRef(new Set());

  const [refundModal, setRefundModal] = useState(null); // { orderId, productId, item, initialAmount }
  const [refundAmountInput, setRefundAmountInput] = useState('');
  const [refundReferenceInput, setRefundReferenceInput] = useState('');
  const [upiVpaInput, setUpiVpaInput] = useState('');
  const [isFetchingVpa, setIsFetchingVpa] = useState(false);
  const [selectedItemsForAction, setSelectedItemsForAction] = useState({});
  const [_bulkShipModal, setBulkShipModal] = useState(false);
  const [bulkShipForm, setBulkShipForm] = useState({ courier: 'India Post', custom_carrier: '', expected_delivery_date: '', shipment_notes: '', pasted_text: '' });
  const [_selectedOrderIds, setSelectedOrderIds] = useState(() => new Set());

  React.useEffect(() => {
    if (messageModal && (messageModal.status === 'RETURN_APPROVED' || messageModal.status === 'RETURN_REJECTED')) {
      const orderObj = messageModal.order;
      if (orderObj?.items) {
        const initial = {};
        const requestedItems = orderObj.items.filter(item => 
          item.return_status && ['RETURN_REQUESTED', 'EXCHANGE_REQUESTED'].includes(item.return_status.toUpperCase())
        );
        requestedItems.forEach(item => {
          initial[item.product_id] = true;
        });
        setSelectedItemsForAction(initial);
      }
    } else {
      setSelectedItemsForAction({});
    }
  }, [messageModal]);

  const load = useCallback(async (p = 1, nextFilter = filter) => {
    const params = { page: p, limit: PAGE_SIZE, search };
    if (nextFilter !== 'ALL') {
      params.status_filter = nextFilter;
    }
    if (dateFilter && dateFilter.start_date && dateFilter.end_date) {
      params.start_date = dateFilter.start_date;
      params.end_date = dateFilter.end_date;
    }
    if (courierFilter) params.courier = courierFilter;
    if (paymentStatusFilter) params.payment_status = paymentStatusFilter;
    if (paymentMethodFilter) params.payment_method = paymentMethodFilter;

    const cached = adminService.getCached('/admin/orders', params);
    if (cached) {
      setRows(cached.data?.items || []);
      setTotal(cached.data?.total || 0);
    } else {
      setLoading(true);
    }
    try {
      const response = await adminService.getOrders(params);
      setRows(response.data.items || []);
      setTotal(response.data.total || 0);
      setPage(p);
      adminService.getDashboardMetrics().then((mRes) => {
        setMetrics(mRes.data || null);
      }).catch(() => {});
    } catch {
    } finally {
      setLoading(false);
    }
  }, [search, filter, dateFilter, courierFilter, paymentStatusFilter, paymentMethodFilter]);

  const loadSilent = useCallback(async (p = 1) => {
    try {
      const params = { page: p, limit: PAGE_SIZE, search, _t: Date.now() };
      if (filter !== 'ALL') params.status_filter = filter;
      if (dateFilter && dateFilter.start_date && dateFilter.end_date) {
        params.start_date = dateFilter.start_date;
        params.end_date = dateFilter.end_date;
      }
      if (courierFilter) params.courier = courierFilter;
      if (paymentStatusFilter) params.payment_status = paymentStatusFilter;
      if (paymentMethodFilter) params.payment_method = paymentMethodFilter;

      const response = await apiClient.get('/admin/orders', {
        params,
        silent: true,
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
          'Expires': '0'
        }
      });
      const items = (response.data.items || []).map((order) => ({
        ...order,
        status: (order.order_status || '').toUpperCase(),
      }));
      setRows(items);
      setTotal(response.data.total || 0);
      adminService.getDashboardMetrics().then((mRes) => {
        setMetrics(mRes.data || null);
      }).catch(() => {});
      setSelectedOrderForModal((prev) => {
        if (!prev) return null;
        const updated = items.find((item) => item.id === prev.id);
        return updated ? updated : prev;
      });
    } catch {
    }
  }, [search, filter, dateFilter, courierFilter, paymentStatusFilter, paymentMethodFilter]);

  useEffect(() => {
    if (!selectedOrderForModal) {
      setTimeLeft(null);
      return;
    }
    
    const isOnlinePending = 
      selectedOrderForModal.payment_status !== 'Paid' &&
      selectedOrderForModal.payment_status !== 'completed' &&
      (selectedOrderForModal.payment_method || '').toLowerCase() !== 'cod' &&
      !['cancelled', 'refunded', 'failed', 'return_approved'].includes((selectedOrderForModal.order_status || '').toLowerCase());

    if (!isOnlinePending) {
      setTimeLeft(null);
      return;
    }

    const calculateTimeLeft = () => {
      const createdTime = new Date(selectedOrderForModal.created_at).getTime();
      const expiryTime = createdTime + 15 * 60 * 1000;
      const now = new Date().getTime();
      const difference = expiryTime - now;

      if (difference <= 0) {
        setTimeLeft('Expired');
        return false;
      }

      const minutes = Math.floor((difference / 1000 / 60) % 60);
      const seconds = Math.floor((difference / 1000) % 60);
      
      const formattedMin = String(minutes).padStart(2, '0');
      const formattedSec = String(seconds).padStart(2, '0');
      
      setTimeLeft(`${formattedMin}:${formattedSec}`);
      return true;
    };

    const active = calculateTimeLeft();
    if (!active) return;

    const timer = setInterval(() => {
      const active = calculateTimeLeft();
      if (!active) {
        clearInterval(timer);
        loadSilent(page);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [selectedOrderForModal, page, loadSilent]);

  useEffect(() => {
    if (skipNextLoadRef.current) {
      skipNextLoadRef.current = false;
      return;
    }
    load(1);
  }, [search, filter, load, dateFilter, courierFilter, paymentStatusFilter, paymentMethodFilter]);

  // Periodic silent polling in the background. Keep it light so row actions stay responsive.
  // Polls every 4 seconds if there is a pending refund, otherwise every 30 seconds.
  useEffect(() => {
    const hasPendingRefund = rows.some(
      (order) => String(order.payment_status || '').toLowerCase() === 'refund_pending'
    );
    const interval = hasPendingRefund ? 4000 : 5000;

    const timer = setInterval(() => {
      loadSilent(page);
    }, interval);
    return () => clearInterval(timer);
  }, [loadSilent, page, rows]);

  const handleViewOrderDetails = (orderId) => {
    const isAdmin = location.pathname.startsWith('/admin');
    const path = isAdmin ? `/admin/orders/${orderId}` : `/superadmin/orders/${orderId}`;
    const orderObj = (rows || []).find(r => r.id === orderId);
    if (orderObj) {
      try {
        localStorage.setItem(`admin_order_detail_${orderId}`, JSON.stringify(orderObj));
      } catch (e) {
        console.error('Failed to cache order detail in localStorage:', e);
      }
    }
    window.open(path, '_blank');
  };

  const handleConfirmManualRefundItem = useCallback(async (restock = true) => {
    if (!refundModal) return;
    const { orderId, productId, isOrderLevel } = refundModal;
    const amountVal = parseFloat(refundAmountInput);
    if (isNaN(amountVal) || amountVal < 0) {
      toast.error("Please enter a valid refund amount.");
      return;
    }
    // A manual refund is only marked paid with the bank/UPI reference of the payout.
    const referenceVal = refundReferenceInput.trim();
    if (!isValidRefundReference(referenceVal)) {
      toast.error('Enter the UTR / RRN of the refund you paid (6-64 letters or digits).');
      return;
    }
    
    if (isOrderLevel) {
      const toastId = toast.loading('Confirming manual refund...');
      try {
        setPendingActionIds(prev => new Set(prev).add(`${orderId}-REFUND_MANUAL`));
        setSubmitting(true);
        const response = await apiClient.put(`/admin/orders/${orderId}/confirm-manual-refund`, {
          reference: referenceVal,
          amount: amountVal,
        });
        apiClient.invalidateCache('/admin/orders');
        const serverOrder = response?.data?.order;
        if (serverOrder) {
          const normalizedOrder = { ...serverOrder, status: (serverOrder.order_status || '').toUpperCase() };
          setRows(prev => prev.map(order => order.id === orderId ? normalizedOrder : order));
          setSelectedOrderForModal(prev => prev?.id === orderId ? normalizedOrder : prev);
        }
        toast.success(response?.data?.message || 'Manual refund confirmed successfully.', { id: toastId });
        setRefundModal(null);
        setTimeout(() => loadSilent(page), 800);
      } catch (err) {
        const detail = err?.data?.detail || err?.response?.data?.detail || err?.message;
        toast.error(detail || 'Failed to confirm manual refund.', { id: toastId });
      } finally {
        setPendingActionIds(prev => {
          const next = new Set(prev);
          next.delete(`${orderId}-REFUND_MANUAL`);
          return next;
        });
        setSubmitting(false);
      }
      return;
    }

    const toastId = toast.loading('Confirming manual refund payout...');
    try {
      const response = await apiClient.post(
        `/admin/orders/${orderId}/items/${productId}/process-refund?restock=${restock}&manual_amount=${amountVal}&is_manual=true&manual_reference=${encodeURIComponent(referenceVal)}`
      );
      apiClient.invalidateCache('/admin/orders');
      
      const serverOrder = response?.data?.order;
      if (serverOrder) {
        const normalizedOrder = { ...serverOrder, status: (serverOrder.order_status || '').toUpperCase() };
        setRows(prev => prev.map(order => order.id === orderId ? normalizedOrder : order));
        setSelectedOrderForModal(prev => prev?.id === orderId ? normalizedOrder : prev);
      }
      
      toast.success('Manual refund confirmed successfully!', { id: toastId });
      setRefundModal(null);
      setTimeout(() => loadSilent(page), 800);
    } catch (err) {
      toast.error(err?.response?.data?.detail || 'Failed to process manual refund', { id: toastId });
    }
  }, [refundModal, refundAmountInput, refundReferenceInput, page, loadSilent]);



  // Background pre-fetch for the most used status filters only; avoid flooding the admin API.
  useEffect(() => {
    const statuses = ['CONFIRMED', 'PACKAGING', 'SHIPPED', 'RETURN_REQUESTED', 'RETURN_APPROVED'];
    const prefetch = async () => {
      for (const s of statuses) {
        try {
          const params = { page: 1, limit: PAGE_SIZE, search: '', status_filter: s };
          await adminService.getOrders(params);
        } catch {
          // Ignore prefetch errors
        }
      }
    };
    const timer = setTimeout(prefetch, 2500);
    return () => clearTimeout(timer);
  }, []);

  const handlePageChange = (newPage) => {
    setExpandedOrderId(null);
    load(newPage);
  };

  const updateStatus = async (orderId, newStatus, message = '', extraData = {}) => {
    if (activeUpdatesRef.current.has(orderId)) return;
    activeUpdatesRef.current.add(orderId);
    const previousRows = rows;
    const previousModalOrder = selectedOrderForModal;
    const toastId = toast.loading('Updating order...');
    try {
      setPendingActionIds(prev => new Set(prev).add(`${orderId}-${newStatus}`));
      setSubmitting(true);
      const optimisticPatch = { ...extraData };
      if (message) optimisticPatch.admin_message = message;
      setRows(prev => prev.map(order => order.id === orderId ? patchOrderStatus(order, newStatus, optimisticPatch) : order));
      setSelectedOrderForModal(prev => prev?.id === orderId ? patchOrderStatus(prev, newStatus, optimisticPatch) : prev);
      setMessageModal(null);
      setTrackingModal(null);
      setTrackingForm({ carrier: '', tracking_id: '', tracking_url: '' });
      setAdminMessage('');
      try {
        localStorage.removeItem(`admin_order_detail_${orderId}`);
      } catch {}
      const response = await adminService.updateOrderStatus(orderId, { status: newStatus, admin_message: message, ...extraData });
      apiClient.invalidateCache('/admin/orders');
      const serverOrder = response?.data?.order || (response?.data?.id ? response.data : null);
      const targetStatus = newStatus.toUpperCase();
      const targetOrderStatus = newStatus.toLowerCase();
      if (serverOrder) {
        const normalizedOrder = {
          ...serverOrder,
          status: (serverOrder.order_status || serverOrder.status || targetStatus).toUpperCase(),
          order_status: (serverOrder.order_status || serverOrder.status || targetOrderStatus).toLowerCase()
        };
        setRows(prev => prev.map(order => order.id === orderId ? normalizedOrder : order));
        setSelectedOrderForModal(prev => prev?.id === orderId ? normalizedOrder : prev);
      } else {
        const fallbackOrder = patchOrderStatus(rows.find(r => r.id === orderId), newStatus, extraData);
        setRows(prev => prev.map(order => order.id === orderId ? fallbackOrder : order));
        setSelectedOrderForModal(prev => prev?.id === orderId ? fallbackOrder : prev);
      }
      if (response?.data?.warning) {
        toast.warning(response.data.warning, { duration: 8000 });
      }
      toast.success(`Order status updated to ${statusLabel(newStatus)}`, { id: toastId });
      setTimeout(() => {
        apiClient.invalidateCache('/admin/orders');
        loadSilent(page);
      }, 500);
    } catch (err) {
      setRows(previousRows);
      setSelectedOrderForModal(previousModalOrder);
        const detail = (err && (err.data?.detail || err.message || err.detail || err?.response?.data?.detail)) || '';
        const lower = String(detail).toLowerCase();
        if (lower.includes('insufficient balance') || lower.includes('your account does not have enough balance') || lower.includes('insufficient funds')) {
          toast.error('Razorpay account has insufficient balance to process the refund. Add funds in Razorpay dashboard or capture new payments before retrying.', { id: toastId, duration: 10000 });
        } else {
          toast.error(detail || 'Unable to update the order status. Please try again.', { id: toastId });
        }
    } finally {
      activeUpdatesRef.current.delete(orderId);
      setPendingActionIds(prev => {
        const next = new Set(prev);
        next.delete(`${orderId}-${newStatus}`);
        return next;
      });
      setSubmitting(false);
    }
  };

  const handleItemReturnAction = async (orderId, productId, action, remarks = '') => {
    const actionKey = `${productId}-${action}`;
    setPendingActionIds(prev => {
      const next = new Set(prev);
      next.add(actionKey);
      return next;
    });
    const toastId = toast.loading(`${action === 'approve' ? 'Approving' : 'Rejecting'} item return...`);
    try {
      try {
        localStorage.removeItem(`admin_order_detail_${orderId}`);
      } catch {}
      const response = await apiClient.post(`/admin/orders/${orderId}/items/${productId}/return-action`, { action, remarks });
      apiClient.invalidateCache('/admin/orders');
      const serverOrder = response?.data?.order;
      if (serverOrder) {
        const normalizedOrder = { ...serverOrder, status: (serverOrder.order_status || '').toUpperCase() };
        setRows(prev => prev.map(order => order.id === orderId ? normalizedOrder : order));
        setSelectedOrderForModal(prev => prev?.id === orderId ? normalizedOrder : prev);
      }
      setMessageModal(null);
      setAdminMessage('');
      toast.success(`Item return ${action}d successfully`, { id: toastId });
      setTimeout(() => loadSilent(page), 800);
    } catch (err) {
      toast.error(err?.response?.data?.detail || `Failed to process item return ${action}`, { id: toastId });
    } finally {
      setPendingActionIds(prev => {
        const next = new Set(prev);
        next.delete(actionKey);
        return next;
      });
    }
  };

  const handleItemReceive = async (orderId, productId) => {
    const actionKey = `${productId}-receive`;
    setPendingActionIds(prev => {
      const next = new Set(prev);
      next.add(actionKey);
      return next;
    });
    const toastId = toast.loading('Marking item as received...');
    try {
      const response = await apiClient.post(`/admin/orders/${orderId}/items/${productId}/receive`);
      apiClient.invalidateCache('/admin/orders');
      const serverOrder = response?.data?.order;
      if (serverOrder) {
        const normalizedOrder = { ...serverOrder, status: (serverOrder.order_status || '').toUpperCase() };
        setRows(prev => prev.map(order => order.id === orderId ? normalizedOrder : order));
        setSelectedOrderForModal(prev => prev?.id === orderId ? normalizedOrder : prev);
      } else {
        const updateOrder = (order) => {
          if (!order) return order;
          const updatedItems = (order.items || []).map(item => {
            if (item.product_id === productId) {
              return { ...item, return_status: item.return_type === 'exchange' ? 'EXCHANGE_RECEIVED' : 'RETURN_RECEIVED' };
            }
            return item;
          });
          return { ...order, items: updatedItems };
        };
        setRows(prev => prev.map(order => order.id === orderId ? updateOrder(order) : order));
        setSelectedOrderForModal(prev => prev?.id === orderId ? updateOrder(prev) : prev);
      }
      toast.success('Item marked as received', { id: toastId });
      await loadSilent(page);
    } catch (err) {
      toast.error(err?.response?.data?.detail || 'Failed to mark item as received', { id: toastId });
    } finally {
      setPendingActionIds(prev => {
        const next = new Set(prev);
        next.delete(actionKey);
        return next;
      });
    }
  };

  const _handleOpenRefundModal = async (orderId, productId, item) => {
    const calc = item.refund_calculations || {};
    const initialAmount = parseFloat(calc.refundable_amount || 0);
    const courierCost = ['REFUND_COMPLETED', 'REFUND_INITIATED'].includes(item.return_status) ? 0 : parseFloat(item.self_shipping_details?.courier_cost || 0);
    const totalRefundDefault = Math.round((initialAmount + courierCost) * 100) / 100;
    setRefundModal({ orderId, productId, item, initialAmount, courierCost, totalRefundDefault, isOrderLevel: false });
    setRefundAmountInput(String(totalRefundDefault));
    setRefundReferenceInput('');
    setUpiVpaInput('');
    setIsFetchingVpa(true);
    try {
      const response = await apiClient.get(`/admin/orders/${orderId}/payment-vpa`);
      if (response.data?.vpa) {
        setUpiVpaInput(response.data.vpa);
      }
    } catch {
    } finally {
      setIsFetchingVpa(false);
    }
  };

  const handleOpenOrderRefundModal = async (order) => {
    const hasReturnRequest = (order.items || []).some(i => i.return_status);
    const itemsToSum = hasReturnRequest
      ? (order.items || []).filter(i => ['RETURN_APPROVED', 'SELF_SHIPPED', 'RETURN_RECEIVED', 'REFUND_INITIATED', 'REFUND_COMPLETED'].includes(i.return_status))
      : (order.items || []);
    
    const initialAmount = itemsToSum.reduce((sum, i) => sum + parseFloat(i.refund_calculations?.refundable_amount || 0), 0);
    const courierCost = itemsToSum.reduce((sum, i) => sum + (['REFUND_COMPLETED', 'REFUND_INITIATED'].includes(i.return_status) ? 0 : parseFloat(i.self_shipping_details?.courier_cost || 0)), 0);
    const totalRefundDefault = Math.round((initialAmount + courierCost) * 100) / 100;

    setRefundModal({
      orderId: order.id,
      isOrderLevel: true,
      refundItems: itemsToSum,
      initialAmount,
      courierCost,
      totalRefundDefault,
      order
    });
    setRefundAmountInput(String(totalRefundDefault));
    setRefundReferenceInput('');
    setUpiVpaInput('');
    setIsFetchingVpa(true);
    try {
      const response = await apiClient.get(`/admin/orders/${order.id}/payment-vpa`);
      if (response.data?.vpa) {
        setUpiVpaInput(response.data.vpa);
      }
    } catch {
    } finally {
      setIsFetchingVpa(false);
    }
  };

  const handleItemProcessRefund = async (orderId, productId, restock = true) => {
    const actionKey = `${productId}-refund`;
    setPendingActionIds(prev => {
      const next = new Set(prev);
      next.add(actionKey);
      return next;
    });
    const toastId = toast.loading('Processing refund...');
    try {
      const response = await apiClient.post(`/admin/orders/${orderId}/items/${productId}/process-refund?restock=${restock}`);
      apiClient.invalidateCache('/admin/orders');
      const serverOrder = response?.data?.order;
      if (serverOrder) {
        const normalizedOrder = { ...serverOrder, status: (serverOrder.order_status || '').toUpperCase() };
        setRows(prev => prev.map(order => order.id === orderId ? normalizedOrder : order));
        setSelectedOrderForModal(prev => prev?.id === orderId ? normalizedOrder : prev);
      }
      const refundedItem = serverOrder?.items?.find(i => String(i.product_id) === String(productId));
      const itemStatus = refundedItem?.return_status;
      const auditList = refundedItem?.audit_timeline || refundedItem?.auditTimeline;
      const lastAudit = Array.isArray(auditList) ? auditList[auditList.length - 1] : null;
      const failReason = response?.data?.warning || lastAudit?.remarks || lastAudit?.remark || lastAudit?.note || 'Refund processing failed. Please try manual refund.';

      if (response?.data?.warning) {
        toast.warning(response.data.warning, { duration: 9000, id: toastId });
      } else if (itemStatus === 'REFUND_FAILED') {
        toast.error(failReason, { duration: 9000, id: toastId });
      } else if (itemStatus === 'REFUND_COMPLETED') {
        toast.success('Refund processed successfully', { id: toastId });
      } else if (itemStatus === 'REFUND_PENDING') {
        toast.info('Refund initiated (pending bank processing)', { id: toastId });
      } else {
        toast.success('Refund processed successfully', { id: toastId });
      }
      setTimeout(() => loadSilent(page), 800);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to process refund', { id: toastId });
    } finally {
      setPendingActionIds(prev => {
        const next = new Set(prev);
        next.delete(actionKey);
        return next;
      });
    }
  };

  const retryRefund = async (orderId) => {
    const previousRows = rows;
    const previousModalOrder = selectedOrderForModal;
    const toastId = toast.loading('Initiating Razorpay refund...');
    try {
      setPendingActionIds(prev => new Set(prev).add(`${orderId}-REFUND_RETRY`));
      setSubmitting(true);
      const response = await adminService.retryRefund(orderId);
      const serverOrder = response?.data?.order;
      if (serverOrder) {
        const normalizedOrder = { ...serverOrder, status: (serverOrder.order_status || '').toUpperCase() };
        setRows(prev => prev.map(order => order.id === orderId ? normalizedOrder : order));
        setSelectedOrderForModal(prev => prev?.id === orderId ? normalizedOrder : prev);
      }
      toast.success(response?.data?.message || 'Razorpay refund has been initiated and is pending bank confirmation.', { id: toastId });
      setTimeout(() => loadSilent(page), 800);
    } catch (err) {
      setRows(previousRows);
      setSelectedOrderForModal(previousModalOrder);
      const detail = err?.data?.detail || err?.response?.data?.detail || err?.message;
      toast.error(detail || 'Razorpay refund could not be retried. Please try again.', { id: toastId });
    } finally {
      setPendingActionIds(prev => {
        const next = new Set(prev);
        next.delete(`${orderId}-REFUND_RETRY`);
        return next;
      });
      setSubmitting(false);
    }
  };

  const _confirmManualRefund = async (orderId) => {
    const toastId = toast.loading('Confirming manual refund...');
    try {
      setPendingActionIds(prev => new Set(prev).add(`${orderId}-REFUND_MANUAL`));
      setSubmitting(true);
      const response = await apiClient.put(`/admin/orders/${orderId}/confirm-manual-refund`);
      apiClient.invalidateCache('/admin/orders');
      const serverOrder = response?.data?.order;
      if (serverOrder) {
        const normalizedOrder = { ...serverOrder, status: (serverOrder.order_status || '').toUpperCase() };
        setRows(prev => prev.map(order => order.id === orderId ? normalizedOrder : order));
        setSelectedOrderForModal(prev => prev?.id === orderId ? normalizedOrder : prev);
      }
      toast.success(response?.data?.message || 'Manual refund confirmed successfully.', { id: toastId });
      setTimeout(() => loadSilent(page), 800);
    } catch (err) {
      const detail = err?.data?.detail || err?.response?.data?.detail || err?.message;
      toast.error(detail || 'Failed to confirm manual refund.', { id: toastId });
    } finally {
      setPendingActionIds(prev => {
        const next = new Set(prev);
        next.delete(`${orderId}-REFUND_MANUAL`);
        return next;
      });
      setSubmitting(false);
    }
  };

  const filtered = (rows || []).filter(order => {
    // 1. Status Filter
    if (filter && filter !== 'ALL') {
      const displayStatus = getDisplayStatus(order);
      if (displayStatus.toUpperCase() !== filter.toUpperCase()) {
        // Special case: 'PACKAGING' matches packed as well
        if (filter.toUpperCase() === 'PACKAGING') {
          if (!['PACKAGING', 'PACKED'].includes(displayStatus.toUpperCase())) return false;
        } else {
          return false;
        }
      }
    }
    // 2. Date Filter
    if (dateFilter?.start_date && dateFilter?.end_date) {
      const orderDate = new Date(order.created_at);
      const startDate = new Date(dateFilter.start_date);
      const endDate = new Date(dateFilter.end_date);
      endDate.setHours(23, 59, 59, 999);
      if (orderDate < startDate || orderDate > endDate) return false;
    }
    // 3. Courier Filter
    if (courierFilter) {
      const orderCourier = (order.courier || '').toLowerCase();
      if (!orderCourier.includes(courierFilter.toLowerCase())) return false;
    }
    // 4. Payment Status Filter
    if (paymentStatusFilter) {
      const payStatus = (order.payment_status || '').toLowerCase();
      if (paymentStatusFilter.toLowerCase() === 'paid') {
        if (!['paid', 'completed'].includes(payStatus)) return false;
      } else if (paymentStatusFilter.toLowerCase() === 'pending') {
        if (['paid', 'completed'].includes(payStatus)) return false;
      } else if (payStatus !== paymentStatusFilter.toLowerCase()) {
        return false;
      }
    }
    // 5. Payment Method Filter
    if (paymentMethodFilter) {
      const method = (order.payment_method || '').toLowerCase();
      if (method !== paymentMethodFilter.toLowerCase()) return false;
    }
    // 6. Search Filter
    if (search) {
      const q = search.toLowerCase();
      const matchId = String(order.id || '').toLowerCase().includes(q);
      const matchOrderNum = String(order.order_number || '').toLowerCase().includes(q);
      const matchName = String(order.shipping_address?.name || order.customer_name || '').toLowerCase().includes(q);
      const matchPhone = String(order.shipping_address?.phone || '').toLowerCase().includes(q);
      const matchRzpPayId = String(order.razorpay_payment_id || '').toLowerCase().includes(q);
      const matchRzpOrdId = String(order.razorpay_order_id || '').toLowerCase().includes(q);
      if (!matchId && !matchOrderNum && !matchName && !matchPhone && !matchRzpPayId && !matchRzpOrdId) return false;
    }
    return true;
  });
  const _totalFilteredPages = Math.ceil(total / PAGE_SIZE);
  const _paginatedOrders = filtered;

  const getStats = () => {
    if (metrics && metrics.order_status_counts) {
      const counts = metrics.order_status_counts;
      const c = {};
      Object.keys(counts).forEach(k => {
        c[k.toLowerCase()] = counts[k];
      });
      return {
        total: metrics.metrics?.total_orders || total,
        confirmed: c.confirmed || 0,
        packaging: (c.packaging || 0) + (c.packed || 0),
        delivered: c.delivered || 0,
      };
    }
    return {
      total: total,
      confirmed: rows.filter(r => (r.status || '').toUpperCase() === 'CONFIRMED').length,
      packaging: rows.filter(r => ['PACKAGING', 'PACKED'].includes((r.status || '').toUpperCase())).length,
      delivered: rows.filter(r => (r.status || '').toUpperCase() === 'DELIVERED').length,
    };
  };

  const stats = getStats();

  if (loading && rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[calc(100vh-160px)] w-full">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-primary mb-3"></div>
        <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">Loading orders...</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-2.5 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-primary" />
            Orders
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 font-medium">View and manage customer orders.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative group flex items-center">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="text"
              placeholder="Search customer, order, payment ID..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs shadow-sm focus:ring-2 focus:ring-primary/20 outline-none w-64"
            />
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (!showFilters) {
                  setTempFilter(filter);
                  setTempCourierFilter(courierFilter);
                  setTempPaymentStatusFilter(paymentStatusFilter);
                  setTempPaymentMethodFilter(paymentMethodFilter);
                  setTempDateFilter(dateFilter);
                  setShowFilters(true);
                } else {
                  setShowFilters(false);
                }
              }}
              className={`flex items-center gap-2 px-4 py-2 border rounded-xl text-xs font-semibold transition-all shadow-sm h-[40px] admin-filter-btn ${
                showFilters || courierFilter || dateFilter || paymentStatusFilter || paymentMethodFilter || filter !== 'ALL'
                  ? 'active-filter'
                  : ''
              }`}
            >
              <Filter className="w-4 h-4" />
              <span>Filter</span>
              {(courierFilter || dateFilter || paymentStatusFilter || paymentMethodFilter || filter !== 'ALL') && (
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              )}
            </button>

            {showFilters && (
              <>
                <div className="fixed inset-0 z-[999]" onClick={() => setShowFilters(false)} />
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl border border-slate-200 shadow-xl p-5 z-[1000] space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-black uppercase tracking-widest text-slate-500">Filter Options</span>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Order Status</label>
                    <select
                      value={tempFilter}
                      onChange={(e) => {
                        setTempFilter(e.target.value || 'ALL');
                      }}
                      className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100/50 border border-slate-200 rounded-xl text-xs font-semibold outline-none transition-colors"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="PENDING">Placed</option>
                      <option value="CONFIRMED">Confirmed</option>
                      <option value="PACKAGING">Packed</option>
                      <option value="SHIPPED">Shipped</option>
                      <option value="IN_TRANSIT">In Transit</option>
                      <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
                      <option value="DELIVERED">Delivered</option>
                      <option value="RETURN_REQUESTED">Return Requested</option>
                      <option value="RETURN_APPROVED">Return Approved</option>
                      <option value="RETURN_REJECTED">Return Rejected</option>
                      <option value="RETURNED">Returned</option>
                      <option value="CANCELLED">Cancelled</option>
                      <option value="FAILED">Failed</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Courier</label>
                    <select
                      value={tempCourierFilter}
                      onChange={(e) => setTempCourierFilter(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100/50 border border-slate-200 rounded-xl text-xs font-semibold outline-none transition-colors"
                    >
                      <option value="">All Couriers</option>
                      <option value="India Post">India Post</option>
                      <option value="Speed Post">Speed Post</option>
                      <option value="DTDC">DTDC</option>
                      <option value="Blue Dart">Blue Dart</option>
                      <option value="Delhivery">Delhivery</option>
                      <option value="Ecom Express">Ecom Express</option>
                      <option value="XpressBees">XpressBees</option>
                      <option value="Professional Couriers">Professional Couriers</option>
                      <option value="Shadowfax">Shadowfax</option>
                      <option value="Ekart">Ekart</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Payment Status</label>
                    <select
                      value={tempPaymentStatusFilter}
                      onChange={(e) => setTempPaymentStatusFilter(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100/50 border border-slate-200 rounded-xl text-xs font-semibold outline-none transition-colors"
                    >
                      <option value="">All Statuses</option>
                      <option value="pending">Pending</option>
                      <option value="paid">Paid</option>
                      <option value="refund_pending">Refund Initiated</option>
                      <option value="refunded">Refund Credited</option>
                      <option value="refund_failed">Refund Failed</option>
                      <option value="failed">Failed</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Payment Method</label>
                    <select
                      value={tempPaymentMethodFilter}
                      onChange={(e) => setTempPaymentMethodFilter(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100/50 border border-slate-200 rounded-xl text-xs font-semibold outline-none transition-colors"
                    >
                      <option value="">All Methods</option>
                      <option value="online">Prepaid (Online)</option>
                      <option value="cod">Cash on Delivery (COD)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-1">Date Range</label>
                    <DateFilterPopover onChange={(v) => setTempDateFilter(v)} initial={tempDateFilter} inlineOpen={true} showFooter={false} />
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setFilter('ALL');
                        setCourierFilter('');
                        setPaymentStatusFilter('');
                        setPaymentMethodFilter('');
                        setDateFilter(null);
                        setPage(1);
                        setShowFilters(false);
                      }}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 text-xs font-bold"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFilter(tempFilter);
                        setCourierFilter(tempCourierFilter);
                        setPaymentStatusFilter(tempPaymentStatusFilter);
                        setPaymentMethodFilter(tempPaymentMethodFilter);
                        setDateFilter(tempDateFilter);
                        setPage(1);
                        setShowFilters(false);
                      }}
                      className="px-4 py-2 rounded-xl bg-primary hover:bg-[#1bb847] text-white text-xs font-bold"
                    >
                      Apply & Close
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {hasPermission('view_analytics') && (
        <div className="hidden md:grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white py-2 px-3 rounded-xl border border-slate-200 shadow-sm flex items-center gap-2.5">
            <div className="w-8 h-8 bg-primary/10 text-primary rounded-lg flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Total Orders</div>
              <div className="text-base font-extrabold text-slate-900 leading-none mt-0.5">{stats.total}</div>
            </div>
          </div>
          <div className="bg-white py-2 px-3 rounded-xl border border-slate-200 shadow-sm flex items-center gap-2.5">
            <div className="w-8 h-8 bg-primary/10 text-primary rounded-lg flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-primary" />
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Confirmed</div>
              <div className="text-base font-extrabold text-slate-900 leading-none mt-0.5">{stats.confirmed}</div>
            </div>
          </div>
          <div className="bg-white py-2 px-3 rounded-xl border border-slate-200 shadow-sm flex items-center gap-2.5">
            <div className="w-8 h-8 bg-secondary-container text-secondary rounded-lg flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Packed</div>
              <div className="text-base font-extrabold text-slate-900 leading-none mt-0.5">{stats.packaging}</div>
            </div>
          </div>
          <div className="bg-white py-2 px-3 rounded-xl border border-slate-200 shadow-sm flex items-center gap-2.5">
            <div className="w-8 h-8 bg-emerald-50 text-emerald-600 rounded-lg flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Delivered</div>
              <div className="text-base font-extrabold text-slate-900 leading-none mt-0.5">{stats.delivered}</div>
            </div>
          </div>
        </div>
      )}

      {/* Horizontal tabs removed to optimize loading speed and unify filters */}



      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto overflow-y-auto admin-table-container-orders">
          <table className="min-w-[1000px] lg:min-w-full">
            <thead className="sticky top-0 bg-slate-50 z-10 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
              <tr>

                <th className="px-8 py-5 text-left text-[11px] font-black text-slate-500 uppercase tracking-wider">Order ID</th>
                <th className="px-8 py-5 text-left text-[11px] font-black text-slate-500 uppercase tracking-wider">Customer</th>
                <th className="px-8 py-5 text-center text-[11px] font-black text-slate-500 uppercase tracking-wider">Status</th>
                <th className="px-8 py-5 text-right text-[11px] font-black text-slate-500 uppercase tracking-wider">Amount</th>
                <th className="px-8 py-5 text-center text-[11px] font-black text-slate-500 uppercase tracking-wider">Actions</th>
                <th className="px-8 py-5 text-center text-[11px] font-black text-slate-500 uppercase tracking-wider">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((order) => {
                const status = getDisplayStatus(order);
                const config = statusConfigs[status] || statusConfigs.PENDING;
                const StatusIcon = config.icon;
                const actions = STATUS_FLOW[status] || [];
                const isOrderPending = [...pendingActionIds].some(id => id === order.id || id.startsWith(`${order.id}-`));

                return (
                   <React.Fragment key={order.id}>
                     <tr className={`hover:bg-slate-100/50 dark:hover:bg-slate-800/30 transition-colors group ${expandedOrderId === order.id ? 'bg-primary/5' : ''}`}>
                       <td className="px-8 py-6">
                          <div className="flex items-center gap-1 mb-1">
                            <span className="font-mono text-xs font-black text-primary">{order.order_number}</span>
                            <button
                              onClick={() => handleCopy(order.order_number)}
                              className="p-0.5 hover:bg-slate-100 rounded text-slate-400 hover:text-primary transition-all"
                              title="Copy Order Number"
                            >
                              {copiedOrderId === order.order_number ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                         <div className="flex items-center gap-2 text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                           <Calendar className="w-3 h-3" />
                           {new Date(order.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                         </div>
                       </td>
                       <td className="px-8 py-6">
                         <div className="font-bold text-slate-800">{order.customer_name || 'Guest User'}</div>
                         <div className="text-[10px] text-slate-500 font-bold uppercase tracking-widest flex items-center gap-1.5 mt-1">
                            <div className={`w-1.5 h-1.5 rounded-full ${String(order.order_status || order.status || '').toLowerCase() === 'overdue' || String(order.payment_status || '').toLowerCase() === 'refund_failed' ? 'bg-rose-500' : isPaidStatus(order.payment_status) ? 'bg-emerald-500' : 'bg-amber-500'}`}></div>
                             <span>
                               {['refund_pending', 'refund_failed', 'refunded'].includes(String(order.payment_status || '').toLowerCase())
                                 ? paymentMethodLabel(order)
                                 : `${paymentMethodLabel(order)} • ${paymentStatusLabel(order)}`}
                             </span>
                           {order.transaction_id && order.transaction_id !== 'COD' && (
                             <span className="font-mono normal-case tracking-normal select-all">{order.transaction_id}</span>
                           )}
                         </div>
                         {order.refund_error && (
                           <div className="mt-2 max-w-sm text-[10px] leading-snug font-semibold text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-2.5 py-1.5">
                             {order.refund_error}
                           </div>
                         )}
                       </td>
                       <td className="px-8 py-6 text-center">
                         <span className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest ${config.bg} ${config.color}`}>
                           <StatusIcon className="w-3 h-3" />
                           {statusLabel(status)}
                         </span>
                       </td>
                       <td className="px-8 py-6 text-right font-black text-slate-900 text-lg">
                         ₹{Number(order.total_amount).toLocaleString('en-IN')}
                       </td>
                       <td className="px-8 py-6">
                          <div className="flex items-center justify-center gap-2">
                            {(() => {
                              if (isOrderPending) {
                                return (
                                  <div className="flex items-center justify-center">
                                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20 text-primary animate-pulse">
                                      <RefreshCcw className="w-3.5 h-3.5 animate-spin" />
                                      <span className="text-[10px] font-black uppercase tracking-widest">Updating Status...</span>
                                    </div>
                                  </div>
                                );
                              }
                              const refundPaymentStatus = String(order.payment_status || '').toLowerCase();
                              const isCod = String(order.payment_method || '').toLowerCase() === 'cod';
                              const showRefundPendingButton = (
                                isCod 
                                  ? ['refund_pending', 'refund_failed'].includes(refundPaymentStatus)
                                  : refundPaymentStatus === 'refund_failed'
                              ) && hasPermission('update_order_status');
                              const allowedActions = actions.filter((a) => {
                                if (a === 'CANCELLED') {
                                  return hasPermission('cancel_orders');
                                }
                                return hasPermission('update_order_status');
                              });
                              const buttons = [];
                              if (showRefundPendingButton) {
                                if (isCod) {
                                  const isRefundManualPending = pendingActionIds.has(`${order.id}-REFUND_MANUAL`);
                                  buttons.push(
                                    <button
                                      key="REFUND_MANUAL"
                                      disabled={isOrderPending}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenOrderRefundModal(order);
                                      }}
                                      className={`px-3 py-1.5 rounded-lg border text-[10px] font-black uppercase tracking-widest transition-all ${
                                        isOrderPending ? 'opacity-60 cursor-wait' : ''
                                      } ${refundPaymentStatus === 'refund_failed' ? 'border-rose-100 text-rose-700 hover:bg-rose-50' : 'border-emerald-100 text-emerald-600 hover:bg-emerald-50'}`}
                                    >
                                      {isRefundManualPending ? 'Confirming' : 'Confirm Manual Refund'}
                                    </button>
                                  );
                                } else {
                                  const isRefundRetryPending = pendingActionIds.has(`${order.id}-REFUND_RETRY`);
                                  buttons.push(
                                    <button
                                      key="REFUND_RETRY"
                                      disabled={isOrderPending}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        retryRefund(order.id);
                                      }}
                                      className={`px-3 py-1.5 rounded-lg border text-[10px] font-black uppercase tracking-widest transition-all ${
                                        isOrderPending ? 'opacity-60 cursor-wait' : ''
                                      } border-sky-100 text-sky-650 hover:bg-sky-50`}
                                    >
                                      {isRefundRetryPending ? 'Retrying' : 'Retry Auto Refund'}
                                    </button>
                                  );
                                }
                              }
                              if (allowedActions.length > 0) {
                                allowedActions.forEach((a) => {
                                  const actionLabels = {
                                    CONFIRMED: 'Confirm',
                                    CANCELLED: 'Cancel',
                                    PACKAGING: 'Mark Packed',
                                    PACKED: 'Mark Packed',
                                    SHIPPED: 'Mark Shipped',
                                    IN_TRANSIT: 'Mark In Transit',
                                    OUT_FOR_DELIVERY: 'Mark Out For Delivery',
                                    DELIVERED: 'Mark Delivered',
                                    FAILED: 'Mark Failed Delivery',
                                    RETURNED: 'Mark Returned',
                                    RETURN_APPROVED: 'Approve Return',
                                    RETURN_REJECTED: 'Reject Return',
                                    REFUNDED: 'Refund'
                                  };
                                  const label = actionLabels[a] || statusLabel(a);
                                  const paymentStatusValue = String(order.payment_status || '').toLowerCase();
                                  const isDeliverWithCOD = a === 'DELIVERED' && String(order.payment_method || '').toLowerCase() === 'cod' && !['paid', 'completed', 'cash on delivery'].includes(paymentStatusValue);
                                  const isThisActionPending = pendingActionIds.has(`${order.id}-${a}`);
                                  const isDisableAction = isOrderPending || submitting;

                                  buttons.push(
                                    <button
                                      key={a}
                                      disabled={isDisableAction}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (isDisableAction) return;
                                        if (a === 'SHIPPED') {
                                          setTrackingModal({ orderId: order.id, status: a });
                                          setTrackingForm({
                                            carrier: order.carrier || 'India Post',
                                            tracking_id: order.tracking_id || '',
                                            expected_delivery_date: order.expected_delivery_date ? new Date(order.expected_delivery_date).toISOString().split('T')[0] : '',
                                            shipment_notes: order.shipment_notes || '',
                                            custom_carrier: ''
                                          });
                                        } else if (['RETURN_APPROVED', 'RETURN_REJECTED', 'CANCELLED'].includes(a)) {
                                          setMessageModal({ orderId: order.id, status: a, order: order });
                                          setAdminMessage('');
                                        } else {
                                          updateStatus(order.id, a, '', isDeliverWithCOD ? { mark_paid: true } : {});
                                        }
                                      }}
                                      className={`px-3 py-1.5 rounded-lg border text-[10px] font-black uppercase tracking-widest transition-all ${
                                        isDisableAction ? 'opacity-60 cursor-wait' : ''
                                      } ${
                                        a === 'CANCELLED' || a === 'RETURN_REJECTED' || a === 'FAILED'
                                          ? 'border-rose-100 text-rose-600 hover:bg-rose-50'
                                          : a === 'DELIVERED' || a === 'RETURN_APPROVED' || a === 'CONFIRMED'
                                          ? 'border-emerald-100 text-emerald-600 hover:bg-emerald-50'
                                          : 'border-primary/20 text-primary hover:bg-primary/10'
                                      }`}
                                    >
                                      {isThisActionPending ? 'Updating' : (isDeliverWithCOD ? 'Deliver & Mark Paid' : label)}
                                    </button>
                                  );
                                });
                              }

                              if (buttons.length > 0) {
                                return <div className="flex items-center justify-center gap-2">{buttons}</div>;
                              }

                              // Orders still in a return/refund flow have follow-up steps on the details page
                              // (mark received, process refund, retry); don't label them "Finalized".
                              const inReturnFlow = (order.items || []).some(it => ['RETURN_APPROVED', 'SELF_SHIPPED', 'RETURN_RECEIVED', 'REFUND_INITIATED', 'REFUND_FAILED', 'EXCHANGE_APPROVED', 'EXCHANGE_RECEIVED', 'EXCHANGE_SHIPPED'].includes(it.return_status));
                              if (inReturnFlow && actions.length === 0) {
                                const isSuper = window.location.pathname.startsWith('/superadmin');
                                return (
                                  <button
                                    type="button"
                                    onClick={() => navigate(`${isSuper ? '/superadmin' : '/admin'}/orders/${order.id}`)}
                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100"
                                  >
                                    <span className="text-[10px] font-black uppercase tracking-widest">Continue Return</span>
                                  </button>
                                );
                              }
                              return (
                                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-500">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span className="text-[10px] font-black uppercase tracking-widest">{actions.length > 0 ? 'No Permission' : 'Finalized'}</span>
                                </div>
                              );
                            })()}
                          </div>
                       </td>
                       <td className="px-8 py-6 text-center">
                          {hasPermission('view_order_details') ? (
                            <button
                               onClick={() => handleViewOrderDetails(order.id)}
                               className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-primary hover:bg-white transition-all shadow-sm"
                            >
                               <Eye className="w-4 h-4" />
                            </button>
                          ) : (
                            <span className="text-[10px] font-bold text-slate-400">Restricted</span>
                          )}
                        </td>
                      </tr>
                    </React.Fragment>

                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && !loading && (
            <div className="p-12 text-center text-slate-500 font-medium italic">
              No orders found matching the filter criteria.
            </div>
          )}
        </div>
        <TablePagination
          currentPage={page}
          totalPages={Math.ceil(total / PAGE_SIZE)}
          onPageChange={handlePageChange}
          totalItems={total}
          pageSize={PAGE_SIZE}
        />
      </div>      {messageModal && (() => {
        const isReturnAction = messageModal.status === 'RETURN_APPROVED' || messageModal.status === 'RETURN_REJECTED';
        const returnRequestedItems = (messageModal.order?.items || []).filter(item => 
          item.return_status && ['RETURN_REQUESTED', 'EXCHANGE_REQUESTED'].includes(item.return_status.toUpperCase())
        );

        return (
          <div className="fixed inset-[-20px] z-[999999] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur">
            <div className="bg-white rounded-3xl p-8 max-w-md w-full border border-slate-100 shadow-2xl space-y-5">
              <div>
                <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">
                  {messageModal.status === 'RETURN_APPROVED' || messageModal.action === 'approve'
                    ? 'Approve Return'
                    : messageModal.status === 'RETURN_REJECTED' || messageModal.action === 'reject'
                    ? 'Reject Return'
                    : 'Cancel Order'}
                </h3>
                <p className="text-xs text-slate-500 mt-1">Provide a custom message or reason to deliver respectively to the customer.</p>
              </div>

              {isReturnAction && returnRequestedItems.length > 0 && (
                <div className="space-y-2 pb-1 border-b border-slate-100 max-h-[180px] overflow-y-auto pr-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Select Items to Process</label>
                  <div className="space-y-1.5">
                    {returnRequestedItems.map((item) => (
                      <div key={item.product_id} className="flex items-center gap-3 p-2.5 border border-slate-100 rounded-xl bg-slate-50/50 hover:bg-slate-50 transition-colors">
                        <input
                          type="checkbox"
                          checked={!!selectedItemsForAction[item.product_id]}
                          onChange={(e) => {
                            setSelectedItemsForAction(prev => ({
                              ...prev,
                              [item.product_id]: e.target.checked
                            }));
                          }}
                          className="w-4 h-4 text-primary rounded border-slate-350 focus:ring-primary/20"
                        />
                        {item.image_url && (
                          <img 
                            src={item.image_url.startsWith('http') ? item.image_url : `https://durgashakti-foils.vercel.app${item.image_url}`} 
                            onError={(e) => { e.target.src = '/logo-durga.webp'; }}
                            alt="" 
                            className="w-8 h-8 rounded-lg object-cover border border-slate-200" 
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate">{item.product_name}</p>
                          <p className="text-[10px] text-slate-500 font-semibold">Qty: {item.returned_quantity || item.quantity}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Message to Customer</label>
                <textarea
                  placeholder={
                    messageModal.status === 'RETURN_APPROVED' || messageModal.action === 'approve'
                      ? "E.g., Your return has been approved. Refund has been initiated."
                      : messageModal.status === 'RETURN_REJECTED' || messageModal.action === 'reject'
                      ? "E.g., Rejection reason: The photo proof does not show any defective quality issues."
                      : "E.g., Order cancelled due to stock unavailability."
                  }
                  value={adminMessage}
                  onChange={(e) => setAdminMessage(e.target.value)}
                  required
                  className="w-full p-4 min-h-[100px] rounded-2xl border border-slate-200 text-xs font-semibold bg-white text-slate-800 focus:ring-2 focus:ring-primary/20 focus:outline-none resize-none"
                />
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setMessageModal(null);
                    setAdminMessage('');
                  }}
                  className="flex-1 h-12 rounded-xl border border-slate-200 text-xs font-black uppercase tracking-widest text-slate-600 hover:bg-slate-50 transition-all"
                >
                  Go Back
                </button>
                <button
                  onClick={async () => {
                    if (messageModal.action) {
                      handleItemReturnAction(messageModal.orderId, messageModal.productId, messageModal.action, adminMessage);
                    } else if (isReturnAction) {
                      const selectedProductIds = Object.keys(selectedItemsForAction).filter(id => selectedItemsForAction[id]);
                      if (selectedProductIds.length === 0) {
                        toast.error('Please select at least one item to process');
                        return;
                      }
                      const action = messageModal.status === 'RETURN_APPROVED' ? 'approve' : 'reject';
                      const toastId = toast.loading(`Processing return requests...`);
                      
                      // Enable loading disable states
                      setPendingActionIds(prev => {
                        const next = new Set(prev);
                        selectedProductIds.forEach(id => next.add(`${id}-${action}`));
                        return next;
                      });

                      try {
                        // Execute sequentially to prevent database concurrent updates race condition
                        for (const productId of selectedProductIds) {
                          await apiClient.post(`/admin/orders/${messageModal.orderId}/items/${productId}/return-action`, { 
                            action, 
                            remarks: adminMessage 
                          });
                        }
                        
                        apiClient.invalidateCache('/admin/orders');
                        toast.success(`Items return processed successfully`, { id: toastId });
                        setMessageModal(null);
                        setAdminMessage('');
                        setTimeout(() => loadSilent(page), 800);
                      } catch (err) {
                        toast.error(err?.response?.data?.detail || 'Failed to process return requests', { id: toastId });
                      } finally {
                        setPendingActionIds(prev => {
                          const next = new Set(prev);
                          selectedProductIds.forEach(id => next.delete(`${id}-${action}`));
                          return next;
                        });
                      }
                    } else {
                      updateStatus(messageModal.orderId, messageModal.status, adminMessage);
                    }
                  }}
                  disabled={!adminMessage.trim() || (isReturnAction && Object.keys(selectedItemsForAction).filter(id => selectedItemsForAction[id]).length === 0) || (isReturnAction && Object.keys(selectedItemsForAction).filter(id => selectedItemsForAction[id]).some(id => pendingActionIds.has(`${id}-${messageModal.status === 'RETURN_APPROVED' ? 'approve' : 'reject'}`)))}
                  className="flex-1 h-12 rounded-xl text-xs font-black uppercase tracking-widest bg-primary hover:bg-emerald-hover text-white shadow-lg shadow-emerald-glow disabled:opacity-50 transition-all"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* eslint-disable-next-line no-constant-binary-expression */}
      {false && (
        <div className="fixed inset-[-20px] z-[999999] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur">
          <div className="bg-white rounded-3xl p-8 max-w-lg w-full border border-slate-100 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto">
            <div>
              <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">Bulk Shipping Details</h3>
              <p className="text-xs text-slate-500 mt-1">Ship multiple orders at once by providing tracking details.</p>
            </div>
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Courier *</label>
                <select
                  value={bulkShipForm.courier}
                  onChange={(e) => setBulkShipForm({ ...bulkShipForm, courier: e.target.value })}
                  className="w-full p-4 rounded-2xl border border-[#26322B] text-xs font-semibold bg-[#131B17] text-white focus:bg-[#19231F] focus:ring-2 focus:ring-primary focus:outline-none"
                >
                  <option value="India Post">India Post</option>
                  <option value="Speed Post">Speed Post</option>
                  <option value="DTDC">DTDC</option>
                  <option value="Blue Dart">Blue Dart</option>
                  <option value="Delhivery">Delhivery</option>
                  <option value="Ecom Express">Ecom Express</option>
                  <option value="XpressBees">XpressBees</option>
                  <option value="Professional Couriers">Professional Couriers</option>
                  <option value="Shadowfax">Shadowfax</option>
                  <option value="Ekart">Ekart</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              {bulkShipForm.courier === 'Other' && (
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Custom Courier Name *</label>
                  <input
                    placeholder="Enter Courier Name"
                    value={bulkShipForm.custom_carrier}
                    onChange={(e) => setBulkShipForm({ ...bulkShipForm, custom_carrier: e.target.value })}
                    className="w-full p-4 rounded-2xl border border-[#26322B] text-xs font-semibold bg-[#131B17] text-white focus:bg-[#19231F] focus:ring-2 focus:ring-primary focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Expected Delivery Date</label>
                <input
                  type="date"
                  value={bulkShipForm.expected_delivery_date}
                  onChange={(e) => setBulkShipForm({ ...bulkShipForm, expected_delivery_date: e.target.value })}
                  className="w-full p-4 rounded-2xl border border-[#26322B] text-xs font-semibold bg-[#131B17] text-white focus:bg-[#19231F] focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Shipment Notes</label>
                <textarea
                  placeholder="Optional shipment notes"
                  value={bulkShipForm.shipment_notes}
                  onChange={(e) => setBulkShipForm({ ...bulkShipForm, shipment_notes: e.target.value })}
                  className="w-full p-4 rounded-2xl border border-[#26322B] text-xs font-semibold bg-[#131B17] text-white focus:bg-[#19231F] focus:ring-2 focus:ring-primary focus:outline-none resize-none h-16"
                />
              </div>

              <div className="border-t border-slate-100 pt-4 space-y-4">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">CSV Tracking Upload</label>
                  <input
                    type="file"
                    accept=".csv,.txt"
                    onChange={(e) => {
                      const file = e.target.files[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = (evt) => {
                        const text = evt.target.result;
                        const lines = text.split('\n');
                        const pairs = [];
                        lines.forEach(line => {
                          const parts = line.split(/[,\t;]+/);
                          if (parts.length >= 2) {
                            const o = parts[0].trim();
                            const t = parts[1].trim();
                            if (o && t) {
                              pairs.push(`${o} - ${t}`);
                            }
                          }
                        });
                        setBulkShipForm(prev => ({ ...prev, pasted_text: pairs.join('\n') }));
                        toast.success(`Parsed ${pairs.length} shipments from CSV!`);
                      };
                      reader.readAsText(file);
                    }}
                    className="text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-black file:uppercase file:bg-primary/10 file:text-primary hover:file:bg-primary/20 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Paste Tracking Numbers (ORDER - TRACKING)</label>
                  <textarea
                    placeholder="E.g. ORD1001 - TRACK001 ORD1002 - TRACK002"
                    value={bulkShipForm.pasted_text}
                    onChange={(e) => setBulkShipForm({ ...bulkShipForm, pasted_text: e.target.value })}
                    className="w-full p-4 rounded-2xl border border-[#26322B] text-xs font-mono bg-[#131B17] text-white focus:bg-[#19231F] focus:ring-2 focus:ring-primary focus:outline-none resize-none h-32"
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setBulkShipModal(false)}
                className="flex-1 h-12 rounded-xl border border-slate-200 text-xs font-black uppercase tracking-widest text-slate-600 hover:bg-slate-50 transition-all"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const toastId = toast.loading('Bulk shipping orders...');
                  try {
                    setSubmitting(true);
                    const payload = {
                      courier: bulkShipForm.courier === 'Other' ? bulkShipForm.custom_carrier : bulkShipForm.courier,
                      expected_delivery_date: bulkShipForm.expected_delivery_date || undefined,
                      shipment_notes: bulkShipForm.shipment_notes || undefined,
                      pasted_text: bulkShipForm.pasted_text || undefined
                    };
                    const res = await adminService.bulkShipOrders(payload);
                    toast.success(res.message || 'Orders shipped successfully!', { id: toastId });
                    if (res.warnings && res.warnings.length > 0) {
                      res.warnings.forEach(w => toast.error(w, { duration: 5000 }));
                    }
                    if (res.errors && res.errors.length > 0) {
                      res.errors.forEach(e => toast.error(e, { duration: 6000 }));
                    }
                    setBulkShipModal(false);
                    setSelectedOrderIds(new Set());
                    setBulkShipForm({ courier: 'India Post', custom_carrier: '', expected_delivery_date: '', shipment_notes: '', pasted_text: '' });
                    load(page);
                  } catch (err) {
                    toast.error(err.message || 'Failed to bulk ship orders', { id: toastId });
                  } finally {
                    setSubmitting(false);
                  }
                }}
                disabled={!bulkShipForm.pasted_text.trim() || (bulkShipForm.courier === 'Other' && !bulkShipForm.custom_carrier.trim()) || submitting}
                className="flex-1 h-12 rounded-xl text-xs font-black uppercase tracking-widest bg-primary hover:bg-emerald-hover text-white shadow-lg shadow-emerald-glow disabled:opacity-50 transition-all"
              >
                Ship All Orders
              </button>
            </div>
          </div>
        </div>
      )}

      {trackingModal && (
        <div className="fixed inset-[-20px] z-[999999] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur">
          <div className="bg-white rounded-3xl p-8 max-w-md w-full border border-slate-100 shadow-2xl space-y-6">
            <div>
              <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">Shipment Details</h3>
              <p className="text-xs text-slate-500 mt-1">Add courier details before marking this order as shipped.</p>
            </div>
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Courier *</label>
                <select
                  value={trackingForm.carrier}
                  onChange={(e) => setTrackingForm({ ...trackingForm, carrier: e.target.value })}
                  className="w-full p-4 rounded-2xl border border-[#26322B] text-xs font-semibold bg-[#131B17] text-white focus:bg-[#19231F] focus:ring-2 focus:ring-primary focus:outline-none"
                >
                  <option value="India Post">India Post</option>
                  <option value="Speed Post">Speed Post</option>
                  <option value="DTDC">DTDC</option>
                  <option value="Blue Dart">Blue Dart</option>
                  <option value="Delhivery">Delhivery</option>
                  <option value="Ecom Express">Ecom Express</option>
                  <option value="XpressBees">XpressBees</option>
                  <option value="Professional Couriers">Professional Couriers</option>
                  <option value="Shadowfax">Shadowfax</option>
                  <option value="Ekart">Ekart</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              {trackingForm.carrier === 'Other' && (
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Custom Courier Name *</label>
                  <input
                    placeholder="Enter Courier Name"
                    value={trackingForm.custom_carrier}
                    onChange={(e) => setTrackingForm({ ...trackingForm, custom_carrier: e.target.value })}
                    className="w-full p-4 rounded-2xl border border-[#26322B] text-xs font-semibold bg-[#131B17] text-white focus:bg-[#19231F] focus:ring-2 focus:ring-primary focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Tracking Number *</label>
                <input
                  placeholder="Tracking ID"
                  value={trackingForm.tracking_id}
                  onChange={(e) => setTrackingForm({ ...trackingForm, tracking_id: e.target.value })}
                  className="w-full p-4 rounded-2xl border border-[#26322B] text-xs font-semibold bg-[#131B17] text-white focus:bg-[#19231F] focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Expected Delivery Date</label>
                <input
                  type="date"
                  value={trackingForm.expected_delivery_date}
                  onChange={(e) => setTrackingForm({ ...trackingForm, expected_delivery_date: e.target.value })}
                  className="w-full p-4 rounded-2xl border border-[#26322B] text-xs font-semibold bg-[#131B17] text-white focus:bg-[#19231F] focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">Shipment Notes</label>
                <textarea
                  placeholder="Optional shipment notes"
                  value={trackingForm.shipment_notes}
                  onChange={(e) => setTrackingForm({ ...trackingForm, shipment_notes: e.target.value })}
                  className="w-full p-4 rounded-2xl border border-[#26322B] text-xs font-semibold bg-[#131B17] text-white focus:bg-[#19231F] focus:ring-2 focus:ring-primary focus:outline-none resize-none h-20"
                />
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setTrackingModal(null)}
                className="flex-1 h-12 rounded-xl border border-slate-200 text-xs font-black uppercase tracking-widest text-slate-600 hover:bg-slate-50 transition-all"
              >
                Go Back
              </button>
              <button
                onClick={() => {
                  const payload = {
                    courier_name: trackingForm.carrier === 'Other' ? trackingForm.custom_carrier : trackingForm.carrier,
                    carrier: trackingForm.carrier === 'Other' ? trackingForm.custom_carrier : trackingForm.carrier,
                    tracking_number: trackingForm.tracking_id,
                    tracking_id: trackingForm.tracking_id,
                    expected_delivery_date: trackingForm.expected_delivery_date || undefined,
                    shipment_notes: trackingForm.shipment_notes || undefined
                  };
                  updateStatus(trackingModal.orderId, trackingModal.status, '', payload);
                }}
                disabled={!trackingForm.tracking_id.trim() || (trackingForm.carrier === 'Other' && !trackingForm.custom_carrier.trim()) || submitting}
                className="flex-1 h-12 rounded-xl text-xs font-black uppercase tracking-widest bg-primary hover:bg-emerald-hover text-white shadow-lg shadow-emerald-glow disabled:opacity-50 transition-all"
              >
                Ship Order
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedOrderForModal && (
        <div className="fixed inset-[-20px] z-[99999] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur animate-in fade-in duration-300">
          <div className="bg-white rounded-[2.5rem] p-8 max-w-5xl w-full border border-slate-100 shadow-2xl flex flex-col max-h-[95vh] animate-in zoom-in-95 duration-300">

            {/* Modal Header */}
            <div className="flex items-center justify-between pb-5 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-3 mb-1">
                  <div className="w-10 h-10 rounded-2xl bg-primary text-white flex items-center justify-center">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                  <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight">Order Details</h2>
                </div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1">
                  Order #{selectedOrderForModal.order_number} • Placed {new Date(selectedOrderForModal.created_at).toLocaleString('en-IN')}
                </p>
              </div>
              <button
                onClick={() => setSelectedOrderForModal(null)}
                className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-900 transition-all hover:scale-105"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            {/* Modal Content - Scrollable */}
            <div className="flex-1 overflow-y-auto py-6 space-y-6 pr-2">

              {/* 3-Column Info Card (Ship to | Payment Details | Order Summary) */}
              <div className="bg-slate-50/50 rounded-3xl border border-slate-200/60 p-6 grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-slate-200/60 shadow-sm">

                {/* Column 1: Ship to */}
                <div className="space-y-2">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Shipping Address</h4>
                  <div className="text-xs text-slate-600 leading-relaxed space-y-0.5 font-semibold">
                    <p className="font-extrabold text-slate-900">{selectedOrderForModal.shipping_address?.full_name || 'Guest User'}</p>
                    <p>{selectedOrderForModal.shipping_address?.address_line1 || 'N/A'}</p>
                    {selectedOrderForModal.shipping_address?.address_line2 && <p>{selectedOrderForModal.shipping_address.address_line2}</p>}
                    <p>{selectedOrderForModal.shipping_address?.city}, {selectedOrderForModal.shipping_address?.state} - {selectedOrderForModal.shipping_address?.pincode}</p>
                    <p className="text-slate-500 font-extrabold mt-2.5 flex items-center gap-1">
                      <PhoneIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {selectedOrderForModal.customer_phone || selectedOrderForModal.shipping_address?.phone || 'N/A'}
                    </p>
                  </div>
                </div>

                {/* Column 2: Payment Details */}
                <div className="space-y-2 pt-4 md:pt-0 md:pl-6">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Payment Method</h4>
                  <div className="text-xs text-slate-500 space-y-2 font-semibold">
                    {(() => {
                      const isCod = String(selectedOrderForModal.payment_method || '').toLowerCase() === 'cod';
                      const isWallet = String(selectedOrderForModal.payment_method || '').toLowerCase().includes('wallet') || String(selectedOrderForModal.payment_status || '').toLowerCase().includes('wallet');
                      const paymentStatus = String(selectedOrderForModal.payment_status || '').toLowerCase();
                      const paidLike = ['paid', 'completed', 'cash on delivery', 'refund_pending', 'refund_failed', 'refunded', 'paid via wallet'].includes(paymentStatus) || isCod || isWallet;
                      const statusLabel =
                        paymentStatus === 'cash on delivery' ? 'To Collect' :
                        paymentStatus === 'paid' || paymentStatus === 'completed' ? 'Paid' :
                        isWallet || paymentStatus.includes('wallet') ? 'Paid via DSF Wallet' :
                        paymentStatus === 'refund_pending' ? 'Refund Initiated' :
                        paymentStatus === 'refund_failed' ? 'Refund Failed' :
                        paymentStatus === 'refunded' ? 'Refund Credited' :
                        paymentStatus ? paymentStatus.replace(/_/g, ' ') : 'Pending';
                      const isRefund = ['refund_pending', 'refunded', 'refund_failed'].includes(paymentStatus);
                      const isRefundFailed = paymentStatus === 'refund_failed';
                      const tone = isRefundFailed
                        ? 'bg-rose-50 text-rose-800 border-rose-100/80'
                        : isRefund
                        ? 'bg-sky-50 text-sky-800 border-sky-100/80'
                        : paidLike
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-100/60'
                          : 'bg-amber-50 text-amber-800 border-amber-100/60';
                      const dot = isRefundFailed ? 'bg-rose-500' : isRefund ? 'bg-sky-500' : paidLike ? 'bg-emerald-500' : 'bg-amber-500';
                      const labelTone = isRefundFailed ? 'text-rose-700' : isRefund ? 'text-sky-700' : paidLike ? 'text-emerald-700' : 'text-amber-700';
                      return (
                        <>
                          <p className="font-extrabold text-slate-900 uppercase tracking-wider">
                            {isWallet ? 'DSF Wallet' : isCod ? 'COD' : 'Prepaid Online'}
                          </p>
                          <div className={`${tone} text-[10px] rounded-xl p-3 border space-y-1.5`}>
                            <p className={`font-extrabold flex items-center gap-1.5 capitalize ${labelTone}`}>
                              <span className={`w-1.5 h-1.5 ${dot} rounded-full ${!paidLike ? 'animate-pulse' : ''}`}></span>
                              {statusLabel}
                            </p>
                            <p className="text-slate-500 uppercase tracking-widest text-[8px] font-black">
                              {isCod ? 'Payment: COD' : 'Payment: Prepaid'}
                            </p>
                            {selectedOrderForModal.transaction_id && (
                              <p className="font-mono text-slate-500 break-all select-all">
                                {selectedOrderForModal.transaction_id === 'COD' ? 'Txn: COD' : `Txn: ${selectedOrderForModal.transaction_id}`}
                              </p>
                            )}
                            {/* Display Customer Payout/UPI Details if present */}
                            {selectedOrderForModal.razorpay_payment_id && (
                              <div className="pt-1 mt-1 border-t border-slate-200/50 space-y-0.5 text-slate-600 font-extrabold">
                                <p className="text-[8px] text-slate-400 font-black uppercase">Customer Razorpay ID</p>
                                <p className="font-mono text-slate-800">{selectedOrderForModal.razorpay_payment_id}</p>
                              </div>
                            )}
                            {/* Refund Payout details helper */}
                            {selectedOrderForModal.payment_status === 'refund_pending' && (() => {
                              const refundItems = (selectedOrderForModal.items || []).filter(i => ['REFUND_COMPLETED', 'REFUND_INITIATED'].includes(i.return_status));
                              const totalRefundAmount = refundItems.reduce((sum, i) => sum + parseFloat(i.refund_calculations?.refundable_amount || 0), 0);
                              const selfShipCost = refundItems.reduce((sum, i) => sum + (['REFUND_COMPLETED', 'REFUND_INITIATED'].includes(i.return_status) ? 0 : parseFloat(i.self_shipping_details?.courier_cost || 0)), 0);
                              const isCod = String(selectedOrderForModal.payment_method || '').toLowerCase() === 'cod';
                              return (
                                <div className="pt-1.5 mt-1 border-t border-dashed border-sky-200 text-sky-900 leading-snug space-y-1.5">
                                  <p className="text-[8px] font-black uppercase text-sky-700">{isCod ? 'Manual' : 'Automatic'} Refund Payout Details</p>
                                  {totalRefundAmount > 0 && (
                                    <p className="text-[11px] font-black text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-100">
                                      Refund Amount: ₹{totalRefundAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </p>
                                  )}
                                  {selfShipCost > 0 && (
                                    <p className="text-[10px] text-slate-600">Self-Ship Courier Cost: ₹{selfShipCost.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                  )}
                                  {isCod ? (
                                    <>
                                      <p>Customer Phone: <span className="font-mono font-extrabold bg-white px-1 py-0.5 rounded border border-sky-100 select-all">{selectedOrderForModal.shipping_address?.phone || 'N/A'}</span></p>
                                      <p className="text-[8px] text-sky-600 font-medium mt-1">Please settle the refund amount manually via UPI / bank transfer and click "Confirm Manual Refund Paid" below.</p>
                                    </>
                                  ) : (
                                    <p className="text-[8px] text-sky-600 font-medium mt-1">The refund has been automatically initiated via Razorpay and will credit to the original payment method. Webhook/reconciliation will update status once credited.</p>
                                  )}
                                </div>
                              );
                            })()}
                            {selectedOrderForModal.transaction_date && (
                              <p className="text-slate-500">Date: {new Date(selectedOrderForModal.transaction_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                            )}
                            {selectedOrderForModal.refund_error && (
                              <p className="text-rose-700 normal-case tracking-normal leading-snug font-semibold">
                                {selectedOrderForModal.refund_error}
                              </p>
                            )}
                            {!paidLike && timeLeft && (
                              <p className="flex items-center gap-1 text-[9px] font-black text-rose-600 animate-pulse mt-1">
                                <Clock className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: '4s' }} />
                                Expires in: {timeLeft}
                              </p>
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* Column 3: Order Summary */}
                <div className="space-y-2 pt-4 md:pt-0 md:pl-6">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Order Summary</h4>
                  {(() => {
                    const metadata = selectedOrderForModal.shipping_address?.shipping_metadata;
                    const subtotal = metadata?.subtotal ?? (selectedOrderForModal.items?.reduce((acc, item) => acc + (item.price * item.quantity), 0) || 0);
                    const shipping = metadata?.shipping_cost ?? (Number(selectedOrderForModal.total_amount) > subtotal ? 350.0 : 0.0);
                    const cgst = metadata?.cgst_amount ?? (Number(selectedOrderForModal.total_amount) > subtotal ? subtotal * 0.09 : 0.0);
                    const sgst = metadata?.sgst_amount ?? (Number(selectedOrderForModal.total_amount) > subtotal ? subtotal * 0.09 : 0.0);
                    const codCharge = metadata?.cod_charge ?? 0.0;

                    return (
                      <div className="space-y-1.5 text-xs text-slate-500 font-semibold">
                        <div className="flex justify-between">
                          <span>Subtotal:</span>
                          <span className="text-slate-900">₹{subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Shipping Cost:</span>
                          <span className="text-slate-900">
                            {shipping > 0
                              ? `₹${shipping.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : "FREE"
                            }
                          </span>
                        </div>
                        {codCharge > 0 && (
                          <div className="flex justify-between">
                            <span>COD Handling Fee:</span>
                            <span className="text-slate-900">₹{codCharge.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          </div>
                        )}
                        {cgst > 0 && (
                          <>
                            <div className="flex justify-between">
                              <span>SGST (9%):</span>
                              <span className="text-slate-900">₹{sgst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>CGST (9%):</span>
                              <span className="text-slate-900">₹{cgst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            </div>
                          </>
                        )}
                        <div className="h-px bg-slate-200/60 my-1" />
                        <div className="flex justify-between font-black text-slate-900 text-sm">
                          <span>Grand Total:</span>
                          <span className="text-primary text-base">₹{Number(selectedOrderForModal.total_amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Shipment Timeline Progress */}
              <div className="bg-white rounded-3xl border border-slate-200/60 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-50">
                  <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Order Shipment Timeline</h4>
                  <span className={`text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full ${
                    selectedOrderForModal.status === 'DELIVERED' ? 'bg-emerald-100 text-emerald-800' :
                    selectedOrderForModal.status === 'CANCELLED' ? 'bg-rose-100 text-rose-800' :
                    'bg-primary/10 text-primary'
                  }`}>
                    {(selectedOrderForModal.status || selectedOrderForModal.order_status || 'PENDING').replace('_', ' ')}
                  </span>
                </div>

                {(() => {
                  const status = (selectedOrderForModal.status || selectedOrderForModal.order_status || '').toLowerCase();
                  const isConfirmed = ['confirmed', 'packaging', 'packed', 'shipped', 'in_transit', 'out_for_delivery', 'delivered', 'return_requested', 'return_approved', 'return_rejected', 'refunded'].includes(status);
                  const isShipped = ['shipped', 'in_transit', 'out_for_delivery', 'delivered', 'return_requested', 'return_approved', 'return_rejected', 'refunded'].includes(status);
                  const isInTransit = ['in_transit', 'out_for_delivery', 'delivered', 'return_requested', 'return_approved', 'return_rejected', 'refunded'].includes(status);
                  const isOutForDelivery = ['out_for_delivery', 'delivered', 'return_requested', 'return_approved', 'return_rejected', 'refunded'].includes(status);
                  const isDelivered = ['delivered', 'return_requested', 'return_approved', 'return_rejected', 'refunded'].includes(status);

                  const steps = [
                    { label: 'Placed', active: true, date: selectedOrderForModal.created_at },
                    { label: 'Confirmed', active: isConfirmed, date: isConfirmed ? selectedOrderForModal.created_at : null },
                    { label: 'Shipped', active: isShipped, date: isShipped ? (selectedOrderForModal.shipped_at || selectedOrderForModal.updated_at) : null },
                    { label: 'In Transit', active: isInTransit, date: null },
                    { label: 'Out For Delivery', active: isOutForDelivery, date: null },
                    { label: 'Delivered', active: isDelivered, date: isDelivered ? (selectedOrderForModal.delivered_at || selectedOrderForModal.updated_at) : null },
                  ];



                  if (status === 'cancelled') {
                    return (
                      <div className="flex items-center gap-3 bg-rose-50 border border-rose-100 rounded-xl p-3 text-rose-800 font-semibold text-xs">
                        <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                        <div>
                          <p className="font-extrabold text-rose-900">Order Cancelled</p>
                          <p className="text-rose-600 mt-0.5">This order was marked as cancelled on {new Date(selectedOrderForModal.updated_at || selectedOrderForModal.created_at).toLocaleString('en-IN')}</p>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div className="relative pt-4 pb-2">
                      {/* Line Background */}
                      <div className="absolute top-[28px] left-[10%] right-[10%] h-1 bg-slate-100 -translate-y-1/2 rounded-full" />
                      {/* Active Line */}
                      <div
                        className="absolute top-[28px] left-[10%] h-1 bg-primary -translate-y-1/2 rounded-full transition-all duration-700"
                        style={{
                          width: isDelivered ? '80%' : isOutForDelivery ? '64%' : isInTransit ? '48%' : isShipped ? '32%' : isConfirmed ? '16%' : '0%'
                        }}
                      />

                      {/* Dots */}
                      <div className="relative flex justify-between">
                        {steps.map((step, idx) => (
                          <div key={idx} className="flex flex-col items-center w-1/6 text-center">
                            <div className={`w-7 h-7 rounded-full flex items-center justify-center border-4 border-white shadow-sm z-10 transition-all ${
                              step.active ? 'bg-primary text-white ring-4 ring-primary/10' : 'bg-slate-200 text-slate-400'
                            }`}>
                              {step.active ? <Check className="w-3 h-3 stroke-[3px]" /> : <span className="text-[9px] font-bold">{idx + 1}</span>}
                            </div>
                            <p className={`text-[11px] mt-2 ${step.active ? 'text-primary font-extrabold' : 'text-slate-400 font-bold'}`}>
                              {step.label}
                            </p>
                            {step.date && (
                              <p className="text-[9px] font-bold text-slate-400 mt-0.5">
                                {new Date(step.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Order Items Table Redesign */}
              <div className="space-y-3">
                <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-primary" />
                  Order Items ({selectedOrderForModal.items?.length || 0})
                </h4>

                <div className="bg-white rounded-3xl border border-slate-200/60 overflow-hidden shadow-sm">
                  <table className="min-w-[600px] lg:min-w-full">
                    <thead className="bg-slate-50/70 border-b border-slate-200">
                      <tr>
                        <th className="px-6 py-4 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">Item Description</th>
                        <th className="px-6 py-4 text-center text-[10px] font-black text-slate-500 uppercase tracking-widest">Qty</th>
                        <th className="px-6 py-4 text-right text-[10px] font-black text-slate-500 uppercase tracking-widest">Unit Price</th>
                        <th className="px-6 py-4 text-right text-[10px] font-black text-slate-500 uppercase tracking-widest">Total Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-semibold text-slate-700 font-bold">
                      {selectedOrderForModal.items?.map((item, idx) => (
                        <tr key={idx} className="bg-white hover:bg-slate-100/50 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="px-6 py-4 text-xs font-extrabold text-slate-900 flex items-center gap-3">
                            {item.image_url ? (
                               <img
                                 src={getProductImage({ name: item.product_name || item.name, image_url: item.image_url })}
                                 onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_FOIL_IMAGE; }}
                                 alt=""
                                 className="w-12 h-12 rounded-lg object-cover bg-slate-50 border border-slate-100 shrink-0 shadow-sm"
                               />
                             ) : (
                              <div className="w-12 h-12 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                                <ShoppingBag className="w-5 h-5 text-primary" />
                              </div>
                            )}
                            <div>
                              <p className="font-extrabold text-slate-900">{item.product_name}</p>
                              <p className="text-[9px] text-slate-400 uppercase tracking-wider font-bold">Sold by: DurgaShakti Foils</p>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-xs text-center font-black text-slate-500">{item.quantity}</td>
                          <td className="px-6 py-4 text-xs text-right font-black text-slate-700">₹{Number(item.price).toLocaleString('en-IN')}</td>
                          <td className="px-6 py-4 text-xs text-right font-black text-primary">₹{Number(item.price * item.quantity).toLocaleString('en-IN')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Shipment Courier Info (If shipped) */}
              {selectedOrderForModal.tracking_id && (
                <div className="bg-sky-50/60 border border-sky-100/80 rounded-3xl p-5 shadow-sm flex items-start gap-4 animate-in fade-in duration-300">
                  <Truck className="w-6 h-6 text-sky-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-[10px] font-black text-sky-700 uppercase tracking-widest mb-1.5">Courier & Tracking details</h4>
                    <div className="text-xs text-slate-600 leading-relaxed font-semibold">
                      <p>Carrier Name: <span className="font-extrabold text-slate-900">{selectedOrderForModal.carrier || 'Courier'}</span></p>
                      <p className="mt-0.5 flex items-center gap-1.5">
                        Tracking Number: <span className="font-mono text-slate-900 select-all font-extrabold">{selectedOrderForModal.tracking_id}</span>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(selectedOrderForModal.tracking_id);
                            toast.success('Tracking number copied!');
                          }}
                          className="p-1 hover:bg-slate-200 rounded text-slate-500 transition-colors"
                          title="Copy Tracking Number"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </p>
                      {selectedOrderForModal.tracking_url && (                        <a
                          href={selectedOrderForModal.tracking_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] font-black text-primary uppercase tracking-widest hover:underline mt-2 inline-block"
                        >
                          Launch Tracking URL &rsaquo;
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Return Details Panel inside modal */}
              {selectedOrderForModal.return_reason && (
                <div className="bg-amber-50/70 border border-amber-100 rounded-3xl p-6 shadow-sm flex flex-col md:flex-row gap-6 items-start animate-in slide-in-from-bottom-2 duration-300">
                  <div className="flex-1 space-y-4">
                    <div className="flex items-center justify-between pb-2 border-b border-amber-100/50">
                      <h4 className="text-[10px] font-black text-amber-700 uppercase tracking-widest flex items-center gap-2">
                        <RefreshCcw className="w-4 h-4 shrink-0" />
                        Return Request Details
                      </h4>
                      <span className={`text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full ${
                        getDisplayStatus(selectedOrderForModal) === 'REFUND_PENDING' ? 'bg-sky-100 text-sky-800 animate-pulse' :
                        getDisplayStatus(selectedOrderForModal) === 'REFUND_FAILED' ? 'bg-rose-100 text-rose-800 border border-rose-200' :
                        getDisplayStatus(selectedOrderForModal) === 'REFUNDED' ? 'bg-emerald-100 text-emerald-800' :
                        selectedOrderForModal.status === 'RETURN_APPROVED' ? 'bg-emerald-100 text-emerald-800' :
                        selectedOrderForModal.status === 'RETURN_REJECTED' ? 'bg-rose-100 text-rose-800' :
                        'bg-amber-100 text-amber-800'
                      }`}>
                        {statusLabel(getDisplayStatus(selectedOrderForModal))}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Customer Return Reason</div>
                        <div className="text-xs font-bold text-slate-800 bg-white p-3 rounded-xl border border-slate-100/60 leading-relaxed shadow-sm">{selectedOrderForModal.return_reason}</div>
                      </div>

                      {selectedOrderForModal.admin_message && (
                        <div className="space-y-1">
                          <div className="text-[9px] font-black text-primary uppercase tracking-widest">Admin Resolution Remarks</div>
                          <div className="text-xs font-bold text-slate-800 bg-white p-3 rounded-xl border border-slate-100/60 leading-relaxed shadow-sm">{selectedOrderForModal.admin_message}</div>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 space-y-3.5">
                      <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Items In This Return Request</div>
                      <div className="space-y-3">
                        {selectedOrderForModal.items?.filter(item => item.return_status).map((item, idx) => (
                          <div key={idx} className="bg-white border border-slate-100 rounded-2xl p-4 shadow-sm space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3 flex-1 min-w-0">
                                {item.image_url && (
                                   <img 
                                     src={getProductImage({ name: item.product_name || item.name, image_url: item.image_url })} 
                                     onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_FOIL_IMAGE; }}
                                     alt="" 
                                     className="w-10 h-10 rounded-lg object-cover border border-slate-100 shrink-0" 
                                   />
                                 )}
                                <div className="min-w-0">
                                  <p className="text-xs font-black text-slate-900 truncate">{item.product_name}</p>
                                  <p className="text-[10px] text-slate-400 font-extrabold">Price: ₹{item.price} • Return Qty: {item.returned_quantity || 1}</p>
                                </div>
                              </div>
                              <span className={`text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                                item.return_status === 'RETURN_REQUESTED' || item.return_status === 'EXCHANGE_REQUESTED' ? 'bg-amber-100 text-amber-800' :
                                item.return_status === 'RETURN_APPROVED' || item.return_status === 'EXCHANGE_APPROVED' ? 'bg-sky-100 text-sky-800' :
                                item.return_status === 'SELF_SHIPPED' ? 'bg-indigo-100 text-indigo-800' :
                                item.return_status === 'RETURN_RECEIVED' || item.return_status === 'EXCHANGE_RECEIVED' ? 'bg-purple-100 text-purple-800' :
                                item.return_status === 'EXCHANGE_SHIPPED' ? 'bg-blue-100 text-blue-800' :
                                item.return_status === 'REFUND_COMPLETED' || item.return_status === 'EXCHANGE_COMPLETED' ? 'bg-emerald-100 text-emerald-800' :
                                'bg-rose-100 text-rose-800'
                              }`}>
                                {item.return_status.replace('_', ' ')}
                              </span>
                            </div>

                            {item.refund_calculations && (() => {
                              const prodRefund = Number(item.refund_calculations.refundable_amount || 0);
                              const courierRefund = Number(item.self_shipping_details?.courier_cost || 0);
                              const isRefunded = ['REFUND_COMPLETED', 'REFUND_INITIATED'].includes(item.return_status);
                              const actualProductRefund = isRefunded ? Math.max(0, prodRefund - courierRefund) : prodRefund;
                              const totalRefundable = isRefunded ? prodRefund : (prodRefund + courierRefund);
                              
                              return (
                                <div className="text-[10px] font-extrabold text-slate-500 bg-slate-50 p-2.5 rounded-xl flex flex-wrap gap-x-4 gap-y-1 w-full">
                                  <span>Product Price: ₹{Number(item.refund_calculations.taxable_amount || 0).toFixed(2)}</span>
                                  <span>CGST 9%: ₹{Number(item.refund_calculations.cgst_amount || 0).toFixed(2)}</span>
                                  <span>SGST 9%: ₹{Number(item.refund_calculations.sgst_amount || 0).toFixed(2)}</span>
                                  <span>Discount Share: {Number(item.refund_calculations.coupon_discount_share || 0) > 0 ? '-' : ''}₹{Number(item.refund_calculations.coupon_discount_share || 0).toFixed(2)}</span>
                                  <span className="text-primary font-black w-full mt-1 border-t border-slate-200/50 pt-1">
                                    Est. Refundable: ₹{totalRefundable.toFixed(2)} 
                                    {courierRefund > 0 ? ` (Product: ₹${actualProductRefund.toFixed(2)} + Courier: ₹${courierRefund.toFixed(2)})` : ''}
                                  </span>
                                </div>
                              );
                            })()}

                            {item.self_shipping_details && (
                              <div className="text-[10px] text-slate-650 font-bold bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1.5">
                                <p className="text-[9px] text-indigo-700 font-black uppercase tracking-wider">Self-Shipping Proof Details</p>
                                <div className="grid grid-cols-2 gap-2">
                                  <p>Courier: <span className="font-extrabold text-slate-900">{item.self_shipping_details.courier_name}</span></p>
                                  <p>Tracking #: <span className="font-mono font-extrabold text-slate-900 select-all">{item.self_shipping_details.tracking_number}</span></p>
                                  {item.self_shipping_details.courier_cost > 0 && <p>Courier Cost: <span className="font-extrabold text-slate-900">₹{item.self_shipping_details.courier_cost}</span></p>}
                                  {item.self_shipping_details.courier_invoice_url && (
                                    <p>
                                      Invoice/Receipt: {' '}
                                      <a href={formatImageUrl(item.self_shipping_details.courier_invoice_url)} target="_blank" rel="noreferrer" className="text-primary font-black underline">
                                        View Attachment
                                      </a>
                                    </p>
                                  )}
                                </div>
                                <div className="pt-2 border-t border-slate-200/50 flex flex-wrap gap-2">
                                  {(() => {
                                    const rawNum = item.self_shipping_details.tracking_number;
                                    const cleanNum = rawNum ? String(rawNum).trim() : '';
                                    const trackUrl = cleanNum ? `https://t.17track.net/en#nums=${cleanNum}` : '';
                                    return (
                                      <a
                                        href={trackUrl || '#'}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase tracking-widest text-[8px] px-3.5 py-2 rounded-lg transition-all shadow-sm"
                                      >
                                        Track Return Shipment
                                      </a>
                                    );
                                  })()}
                                </div>
                                {item.self_shipping_details.notes && (
                                  <p className="text-[10px] text-slate-500 italic">Notes: {item.self_shipping_details.notes}</p>
                                )}
                              </div>
                            )}

                            {item.return_status === 'RETURN_APPROVED' && (
                              <div className="text-[10px] text-amber-400 font-extrabold bg-amber-500/10 p-3 rounded-xl border border-amber-500/20 flex flex-col gap-1">
                                <p className="uppercase tracking-wider font-black text-amber-400">Self-Shipping Status</p>
                                <p className="font-semibold text-amber-200/90">Self Shipping by customer is pending. The customer has a maximum of 3 days to submit courier/tracking details.</p>
                              </div>
                            )}

                            <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-50">
                              {item.return_status === 'RETURN_REQUESTED' && !['return_approved', 'return_rejected', 'refunded'].includes((selectedOrderForModal.order_status || '').toLowerCase()) && (
                                <>
                                  <button
                                    disabled={pendingActionIds.has(`${item.product_id}-approve`) || pendingActionIds.has(`${item.product_id}-reject`)}
                                    onClick={() => {
                                      setMessageModal({
                                        orderId: selectedOrderForModal.id,
                                        productId: item.product_id,
                                        action: 'approve'
                                      });
                                      setAdminMessage('');
                                    }}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase tracking-widest text-[8px] px-3.5 py-2 rounded-lg transition-all disabled:opacity-50"
                                  >
                                    Approve Return
                                  </button>
                                  <button
                                    disabled={pendingActionIds.has(`${item.product_id}-approve`) || pendingActionIds.has(`${item.product_id}-reject`)}
                                    onClick={() => {
                                      setMessageModal({
                                        orderId: selectedOrderForModal.id,
                                        productId: item.product_id,
                                        action: 'reject'
                                      });
                                      setAdminMessage('');
                                    }}
                                    className="bg-rose-600 hover:bg-rose-700 text-white font-black uppercase tracking-widest text-[8px] px-3.5 py-2 rounded-lg transition-all disabled:opacity-50"
                                  >
                                    Reject Return
                                  </button>
                                </>
                              )}

                              {item.return_status === 'SELF_SHIPPED' && (
                                 <button
                                   onClick={() => handleItemReceive(selectedOrderForModal.id, item.product_id)}
                                   disabled={pendingActionIds.has(`${item.product_id}-receive`)}
                                   className="bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase tracking-widest text-[8px] px-3.5 py-2 rounded-lg transition-all disabled:opacity-50"
                                 >
                                   {pendingActionIds.has(`${item.product_id}-receive`) ? 'Processing...' : 'Mark Received'}
                                 </button>
                               )}

                               {item.return_status === 'RETURN_RECEIVED' && (
                                 <button
                                   onClick={() => {
                                     if (window.confirm("Are you sure you want to initiate an automatic Razorpay refund for this item?")) {
                                       handleItemProcessRefund(selectedOrderForModal.id, item.product_id, true);
                                     }
                                   }}
                                   disabled={pendingActionIds.has(`${item.product_id}-refund`)}
                                   className="bg-primary hover:bg-emerald-hover text-white font-black uppercase tracking-widest text-[8px] px-3.5 py-2 rounded-lg transition-all shadow-md shadow-emerald-glow disabled:opacity-50"
                                 >
                                   {pendingActionIds.has(`${item.product_id}-refund`) ? 'Refunding...' : 'Process Refund & Restock'}
                                 </button>
                               )}
                               
                               {['REFUND_INITIATED', 'REFUND_FAILED'].includes(item.return_status) && (
                                  <button
                                    onClick={() => {
                                      if (window.confirm("Are you sure you want to retry/process the automatic Razorpay refund for this item?")) {
                                        handleItemProcessRefund(selectedOrderForModal.id, item.product_id, true);
                                      }
                                    }}
                                    disabled={pendingActionIds.has(`${item.product_id}-refund`)}
                                    className="bg-sky-600 hover:bg-sky-700 text-white font-black uppercase tracking-widest text-[8px] px-3.5 py-2 rounded-lg transition-all shadow-md shadow-sky-glow disabled:opacity-50"
                                  >
                                    {pendingActionIds.has(`${item.product_id}-refund`) ? 'Refunding...' : 'Retry Auto Refund'}
                                  </button>
                                )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {selectedOrderForModal.return_image_url && (
                    <div className="w-full md:w-44 shrink-0 space-y-2">
                      <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Uploaded Return Proof</div>
                      <div className="flex flex-wrap gap-2">
                        {selectedOrderForModal.return_image_url.split(',').map((url, idx) => {
                          const isVideo = url.match(/\.(mp4|mov|webm|ogg|avi)(\?|$)/i) || url.includes('/video/');
                          const fullUrl = formatImageUrl(url);
                          return (
                             <div key={idx} className="relative rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-sm hover:ring-2 hover:ring-primary transition-all w-28 h-28 flex items-center justify-center group cursor-pointer">
                              {isVideo ? (
                                <a
                                  href={fullUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="w-full h-full block relative"
                                >
                                  <video src={fullUrl} className="w-full h-full object-cover" muted autoPlay loop playsInline />
                                  <div className="absolute inset-0 bg-black/30 flex items-center justify-center group-hover:bg-black/50 transition-colors">
                                    <div className="w-7 h-7 rounded-full bg-white/30 backdrop-blur-sm flex items-center justify-center text-white border border-white/20">
                                      <svg className="w-3 h-3 fill-current ml-0.5" viewBox="0 0 24 24">
                                        <path d="M8 5v14l11-7z" />
                                      </svg>
                                    </div>
                                  </div>
                                </a>
                              ) : (
                                <a
                                  href={fullUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="w-full h-full block"
                                >
                                  <img
                                    src={fullUrl}
                                    onError={(e) => { e.target.src = '/logo-durga.webp'; }}
                                    alt="Proof"
                                    className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                                  />
                                </a>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Return Tracking Timeline */}
              {selectedOrderForModal.items?.some(i => i.return_status) && (() => {
                const returnedItems = (selectedOrderForModal.items || []).filter(i => i.return_status);
                const hasApproved = returnedItems.some(i => ['RETURN_APPROVED', 'SELF_SHIPPED', 'RETURN_RECEIVED', 'REFUND_INITIATED', 'REFUND_FAILED', 'REFUND_COMPLETED'].includes(i.return_status));
                const hasSelfShipped = returnedItems.some(i => ['SELF_SHIPPED', 'RETURN_RECEIVED', 'REFUND_INITIATED', 'REFUND_FAILED', 'REFUND_COMPLETED'].includes(i.return_status));
                const hasReceived = returnedItems.some(i => ['RETURN_RECEIVED', 'REFUND_INITIATED', 'REFUND_FAILED', 'REFUND_COMPLETED'].includes(i.return_status));
                const hasRefunded = returnedItems.some(i => ['REFUND_INITIATED', 'REFUND_COMPLETED'].includes(i.return_status)) || selectedOrderForModal.payment_status === 'refunded' || selectedOrderForModal.order_status === 'refunded';
                const isRejected = (returnedItems.length > 0 && returnedItems.every(i => i.return_status === 'RETURN_REJECTED')) || selectedOrderForModal.order_status === 'return_rejected';
                const isRefundFailed = selectedOrderForModal.payment_status === 'refund_failed' || returnedItems.some(i => i.return_status === 'REFUND_FAILED');

                let returnSteps = [];
                let progressWidth = '0%';
                let timelineTitle = 'Return Request Timeline';

                if (isRejected) {
                  returnSteps = [
                    { label: 'Return Requested', active: true, date: selectedOrderForModal.updated_at },
                    { label: 'Return Rejected', active: true, date: selectedOrderForModal.updated_at, rejected: true }
                  ];
                  progressWidth = '100%';
                  timelineTitle = 'Return Request Declined';
                } else if (hasRefunded || hasReceived || isRefundFailed) {
                  const isRefundInitiated = selectedOrderForModal.payment_status === 'refund_pending' || isRefundFailed || selectedOrderForModal.payment_status === 'refunded' || selectedOrderForModal.order_status === 'refunded';
                  const isRefundCredited = selectedOrderForModal.payment_status === 'refunded' || selectedOrderForModal.order_status === 'refunded';
                  returnSteps = [
                    { label: 'Return Received', active: true, date: selectedOrderForModal.updated_at },
                    { label: 'Refund Initiated', active: isRefundInitiated, date: isRefundInitiated ? selectedOrderForModal.updated_at : null },
                    { label: isRefundFailed ? 'Refund Failed' : 'Refund Credited', active: isRefundCredited, date: isRefundCredited ? selectedOrderForModal.updated_at : null, rejected: isRefundFailed }
                  ];
                  progressWidth = isRefundCredited ? '100%' : isRefundInitiated ? '50%' : '0%';
                  timelineTitle = 'Refund Process Timeline';
                } else {
                  returnSteps = [
                    { label: 'Return Requested', active: true, date: selectedOrderForModal.created_at },
                    { label: 'Approved for Return', active: hasApproved, date: hasApproved ? selectedOrderForModal.updated_at : null },
                    { label: 'Return Item Shipped', active: hasSelfShipped, date: null },
                    { label: 'Physically Received', active: hasReceived, date: null }
                  ];
                  progressWidth = hasReceived ? '100%' : hasSelfShipped ? '66.6%' : hasApproved ? '33.3%' : '0%';
                  timelineTitle = 'Self-Shipment Tracking Timeline';
                }

                return (
                  <div className="bg-slate-50 border border-slate-200/60 rounded-3xl p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-6 pb-2 border-b border-slate-200">
                      <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest">{timelineTitle}</h3>
                    </div>
                    <div className="relative pt-6 pb-2 overflow-x-auto">
                      <div className="relative" style={{ minWidth: returnSteps.length === 2 ? '300px' : '560px' }}>
                        <div className="absolute top-[16px] left-[12%] right-[12%] h-1 bg-slate-250 -translate-y-1/2 rounded-full" />
                        <div
                          className={`absolute top-[16px] left-[12%] h-1 -translate-y-1/2 rounded-full transition-all duration-700 ease-out bg-primary`}
                          style={{ width: `calc(${progressWidth} * 0.76)` }}
                        />
                        <div className="relative flex justify-between px-[8%]">
                          {returnSteps.map((step, idx) => (
                            <div key={step.label} className="flex flex-col items-center text-center" style={{ width: `${100 / returnSteps.length}%` }}>
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center border-4 border-white shadow-sm z-10 transition-all duration-300 ${
                                step.active
                                  ? step.rejected ? 'bg-rose-600 text-white ring-4 ring-rose-100' : 'bg-primary text-white ring-4 ring-primary/10'
                                  : 'bg-slate-200 text-slate-400'
                              }`}>
                                {step.active ? (step.rejected ? <XCircle className="w-3.5 h-3.5 stroke-[3px]" /> : <Check className="w-3.5 h-3.5 stroke-[3px]" />) : <span className="text-[10px] font-bold">{idx + 1}</span>}
                              </div>
                              <p className={`text-[10px] mt-2.5 leading-tight font-black ${step.active ? step.rejected ? 'text-rose-600' : 'text-primary' : 'text-slate-400'}`}>
                                {step.label}
                              </p>
                              {step.date && (
                                <p className="text-[8px] font-bold text-slate-400 mt-1">
                                  {new Date(step.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="pt-5 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3">
              {(() => {
                const hasReturnRequest = (selectedOrderForModal.items || []).some(i => i.return_status);
                const itemsToSum = hasReturnRequest
                  ? (selectedOrderForModal.items || []).filter(i => ['RETURN_APPROVED', 'SELF_SHIPPED', 'RETURN_RECEIVED', 'REFUND_INITIATED', 'REFUND_COMPLETED'].includes(i.return_status))
                  : (selectedOrderForModal.items || []);
                const totalRefundAmount = itemsToSum.reduce((sum, i) => {
                  const itemAmount = parseFloat(i.refund_calculations?.refundable_amount || 0);
                  const courierCost = ['REFUND_COMPLETED', 'REFUND_INITIATED'].includes(i.return_status) ? 0 : parseFloat(i.self_shipping_details?.courier_cost || 0);
                  return sum + itemAmount + courierCost;
                }, 0);

                const isCod = String(selectedOrderForModal.payment_method || '').toLowerCase() === 'cod';
                const showRefundActions = (
                  isCod
                    ? ['refund_pending', 'refund_failed'].includes(selectedOrderForModal.payment_status)
                    : ['refund_pending', 'refund_failed'].includes(selectedOrderForModal.payment_status)
                ) && totalRefundAmount > 0;
                const showRefundInfo = ['refund_pending', 'refunded', 'refund_failed'].includes(selectedOrderForModal.payment_status) && totalRefundAmount > 0;

                return (
                  <>
                    {showRefundInfo ? (
                      <div className="text-[11px] font-bold text-left w-full sm:w-auto flex flex-wrap items-center gap-2">
                        {(() => {
                          const pMethod = (selectedOrderForModal.payment_method || '').toLowerCase();
                          const pStatus = (selectedOrderForModal.payment_status || '').toLowerCase();
                          const isWallet = pMethod === 'wallet' || pMethod === 'dsf_wallet' || pStatus.includes('wallet');
                          const formattedAmount = `₹${totalRefundAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                          const customerPhone = selectedOrderForModal.shipping_address?.phone || selectedOrderForModal.user_phone;
                          
                          if (pStatus === 'refunded') {
                            return (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 font-semibold shadow-xs">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                {isWallet ? `Credited ${formattedAmount} to DSF Wallet` : `Refunded ${formattedAmount} to Customer`}
                                {customerPhone && <span className="font-mono opacity-80 text-[10px]">({customerPhone})</span>}
                              </span>
                            );
                          } else if (pStatus === 'refund_pending') {
                            return (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60 font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-ping"></span>
                                Refund of {formattedAmount} Initiated {customerPhone ? `(${customerPhone})` : ''}
                              </span>
                            );
                          } else {
                            return (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 font-semibold">
                                Refund Amount: {formattedAmount}
                              </span>
                            );
                          }
                        })()}
                      </div>
                    ) : (
                      <div></div>
                    )}
                    <div className="flex gap-3 justify-end w-full sm:w-auto shrink-0">
                      {showRefundActions && hasPermission('update_order_status') && (
                        String(selectedOrderForModal.payment_method || '').toLowerCase() === 'cod' ? (
                          <button
                            onClick={() => {
                              handleOpenOrderRefundModal(selectedOrderForModal);
                            }}
                            className="px-6 h-12 rounded-xl text-xs font-black uppercase tracking-widest bg-emerald-600 hover:bg-emerald-700 text-white transition-all hover:scale-[1.02] transform active:scale-[0.98] shadow-md shadow-emerald-glow"
                          >
                            Confirm Manual Refund Paid
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              retryRefund(selectedOrderForModal.id);
                            }}
                            className="px-6 h-12 rounded-xl text-xs font-black uppercase tracking-widest bg-sky-600 hover:bg-sky-700 text-white transition-all hover:scale-[1.02] transform active:scale-[0.98] shadow-md shadow-sky-glow"
                          >
                            Retry Auto Refund
                          </button>
                        )
                      )}
                      <button
                        onClick={() => setSelectedOrderForModal(null)}
                        className="px-6 h-12 rounded-xl text-xs font-black uppercase tracking-widest bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all hover:scale-[1.02] transform active:scale-[0.98]"
                      >
                        Close
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>

          </div>
        </div>
      )}

      {/* Manual Refund Payout Modal */}
      {refundModal && (
        <div className="fixed inset-[-20px] bg-black/60 backdrop-blur-sm z-[999999] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 md:p-8 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200 text-slate-800">
            <button
              onClick={() => setRefundModal(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-650 transition-colors cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div className="space-y-6">
              <div>
                <span className="text-[10px] font-mono font-black uppercase tracking-[0.2em] text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-full border border-emerald-100">
                  Manual Payout
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-3 tracking-tight uppercase">Refund Settlement</h3>
                <p className="text-xs text-slate-500 font-semibold mt-1">
                  Decide the refund amount, scan the generated UPI QR code to make the manual transfer, and confirm once complete.
                </p>
              </div>

              {/* Product / Order info */}
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/60 space-y-1 text-slate-700">
                {refundModal.isOrderLevel ? (
                  <>
                    <p className="text-xs font-bold">
                      Order: <span className="font-semibold text-slate-650">{refundModal.order?.order_number}</span>
                    </p>
                    <p className="text-xs font-bold">
                      Calculated Value: <span className="font-mono text-slate-600">₹{parseFloat(refundModal.initialAmount || 0).toFixed(2)}</span>
                    </p>
                    {refundModal.courierCost > 0 && (
                      <p className="text-xs font-bold">
                        Self-Ship Courier Cost: <span className="font-mono text-slate-600">₹{parseFloat(refundModal.courierCost || 0).toFixed(2)}</span>
                      </p>
                    )}
                    {(refundModal.refundItems || []).some(i => i.self_shipping_details?.invoice_url) && (
                      <div className="mt-2 space-y-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Self-Ship Receipts:</span>
                        {(refundModal.refundItems || []).filter(i => i.self_shipping_details?.invoice_url).map((i, idx) => (
                          <p key={idx} className="text-xs">
                            <a
                              href={formatImageUrl(i.self_shipping_details.invoice_url)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline font-bold inline-flex items-center gap-1"
                            >
                              Receipt for {i.product_name}
                            </a>
                          </p>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-xs font-bold">Product: <span className="font-semibold text-slate-600">{refundModal.item?.product_name}</span></p>
                    <p className="text-xs font-bold">Calculated Value: <span className="font-mono text-slate-600">₹{refundModal.initialAmount}</span></p>
                    {refundModal.item?.self_shipping_details?.courier_cost > 0 && (
                      <p className="text-xs font-bold">
                        Self-Ship Courier Cost: <span className="font-mono text-slate-600">₹{refundModal.item.self_shipping_details.courier_cost}</span>
                      </p>
                    )}
                    {refundModal.item?.self_shipping_details?.invoice_url && (
                      <p className="text-xs mt-1">
                        <a
                          href={formatImageUrl(refundModal.item.self_shipping_details.invoice_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline font-bold inline-flex items-center gap-1"
                        >
                          View Self-Ship Invoice / Receipt
                        </a>
                      </p>
                    )}
                  </>
                )}
              </div>

              {/* Amount input */}
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1.5">
                  Refund Payout Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={refundAmountInput}
                  onChange={(e) => setRefundAmountInput(e.target.value)}
                  className="w-full h-11 px-4 border border-slate-200 dark:border-[#26322B] rounded-xl text-sm font-bold focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary placeholder-slate-350 bg-slate-50/50 dark:bg-[#131B17] text-slate-800 dark:text-white"
                  placeholder="Enter payout amount"
                />
              </div>

              {/* UPI ID input */}
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1.5 flex items-center justify-between">
                  <span>Customer UPI ID / VPA</span>
                  {isFetchingVpa && <span className="text-primary animate-pulse normal-case font-bold">Fetching...</span>}
                </label>
                <input
                  type="text"
                  value={upiVpaInput}
                  onChange={(e) => setUpiVpaInput(e.target.value)}
                  className="w-full h-11 px-4 border border-slate-200 dark:border-[#26322B] rounded-xl text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary placeholder-slate-350 bg-slate-50/50 dark:bg-[#131B17] text-slate-800 dark:text-white"
                  placeholder="Enter UPI VPA (e.g. user@okaxis)"
                />
              </div>

              {/* Payout reference: required before a manual refund can be marked paid */}
              <div>
                <label htmlFor="refund-reference" className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1.5">
                  Bank UTR / UPI RRN of the payout (required)
                </label>
                <input
                  id="refund-reference"
                  type="text"
                  value={refundReferenceInput}
                  onChange={(e) => setRefundReferenceInput(e.target.value)}
                  maxLength={64}
                  className="w-full h-11 px-4 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary placeholder-slate-350 bg-slate-50/50"
                  placeholder="e.g. 412345678901"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Pay the customer first, then enter the reference from your bank or UPI app. The customer sees this reference.
                </p>
              </div>

              {/* QR Code section removed since COD refunds/returns are disabled */}

              {/* Actions */}
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setRefundModal(null)}
                  className="flex-1 h-12 rounded-xl text-xs font-black uppercase tracking-widest bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleConfirmManualRefundItem(true)}
                  className="flex-1 h-12 rounded-xl text-xs font-black uppercase tracking-widest bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer shadow-md shadow-emerald-glow flex items-center justify-center gap-1.5"
                  disabled={!refundAmountInput || parseFloat(refundAmountInput) <= 0 || !isValidRefundReference(refundReferenceInput.trim())}
                >
                  Confirm Refund Paid
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Simple Boxes icon for packed since lucide-react might not have specific PackageCheck
const _Boxes = ({ className }) => (
  <svg className={className} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.71a2 2 0 0 0 2.06 0l3-1.71a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71l-3-1.71a2 2 0 0 0-2.06 0l-3 1.71z"/><path d="m7 16.5-4.74-2.85"/><path d="m7 16.5 4.74-2.85"/><path d="M7 16.5v5.17"/><path d="M12.97 4.92A2 2 0 0 0 12 6.63v3.24a2 2 0 0 0 .97 1.71l3 1.71a2 2 0 0 0 2.06 0l3-1.71a2 2 0 0 0 .97-1.71V6.63a2 2 0 0 0-.97-1.71l-3-1.71a2 2 0 0 0-2.06 0l-3 1.71z"/><path d="m17 8.5-4.74-2.85"/><path d="m17 8.5 4.74-2.85"/><path d="M17 8.5v5.17"/><path d="M2.97 4.92A2 2 0 0 0 2 6.63v3.24a2 2 0 0 0 .97 1.71l3 1.71a2 2 0 0 0 2.06 0l3-1.71a2 2 0 0 0 .97-1.71V6.63a2 2 0 0 0-.97-1.71l-3-1.71a2 2 0 0 0-2.06 0l-3 1.71z"/><path d="m7 8.5-4.74-2.85"/><path d="m7 8.5 4.74-2.85"/><path d="M7 8.5v5.17"/></svg>
);

export default OrdersPage;
