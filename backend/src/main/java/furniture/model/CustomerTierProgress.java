package furniture.model;

import java.math.BigDecimal;

// Hạng hiện tại và dữ liệu tiến độ dùng trên màn hồ sơ.
public record CustomerTierProgress(String tier, BigDecimal totalSpent, long completedOrders,
                                   String nextTier, BigDecimal nextThreshold) {}
