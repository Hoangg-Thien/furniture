package furniture.model.admin.invoice;

import java.math.BigDecimal;

// Số liệu tổng hợp cho các nhóm trạng thái trên trang hóa đơn.
public record InvoiceStatusCountDto(
        long total,
        BigDecimal totalRevenue,
        long cashCount,
        long bankTransferCount,
        long posCardCount,
        long eWalletCount,
        long paidCount,
        long refundedCount
) {
}
