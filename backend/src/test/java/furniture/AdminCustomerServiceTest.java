package furniture;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.util.Collections;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import static org.mockito.ArgumentMatchers.any;
import org.mockito.Mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import org.mockito.junit.jupiter.MockitoExtension;

import furniture.model.admin.customer.CustomerDetailResponse;
import furniture.model.admin.customer.UpdateCustomerRequest;
import furniture.repository.AdminCustomerRepository;
import furniture.service.AdminCustomerService;

// Kiểm tra truy vấn và chỉnh hồ sơ khách trong quản trị.
@ExtendWith(MockitoExtension.class)
public class AdminCustomerServiceTest {

    @Mock
    private AdminCustomerRepository adminCustomerRepository;

    private AdminCustomerService adminCustomerService;

    @BeforeEach
    void setUp() {
        adminCustomerService = new AdminCustomerService(adminCustomerRepository);
    }

    @Test
    void tierChangesOnlyWhenCumulativeSpendingReachesTheNextThreshold() {
        String[] tiers = {"NEW", "SILVER", "GOLD", "PLATINUM", "VIP_DIAMOND"};
        long[] thresholds = {10_000_000, 50_000_000, 100_000_000, 300_000_000};
        for (int i = 0; i < thresholds.length; i++) {
            assertEquals(tiers[i], furniture.model.CustomerTier.forSpend(BigDecimal.valueOf(thresholds[i] - 1)).name());
            assertEquals(tiers[i + 1], furniture.model.CustomerTier.forSpend(BigDecimal.valueOf(thresholds[i])).name());
        }
    }

    @Test
    void testGetCustomerDetail_Success() {
        Long customerId = 1L;
        Map<String, Object> map = new java.util.HashMap<>();
        map.put("id", customerId);
        map.put("user_id", 10L);
        map.put("username", "customer_an");
        map.put("full_name", "Nguyễn Văn An");
        map.put("phone", "0901234567");
        map.put("email", "an.nv@gmail.com");
        map.put("address", "Hà Nội");
        map.put("total_orders", 4L);
        map.put("completed_orders", 4L);
        map.put("total_spent", new BigDecimal("68500000"));
        map.put("is_user_active", true);
        map.put("created_at", new Timestamp(System.currentTimeMillis()));

        when(adminCustomerRepository.findCustomerByIdWithStats(customerId)).thenReturn(Optional.of(map));

        when(adminCustomerRepository.findOrdersByCustomerId(customerId)).thenReturn(Collections.emptyList());

        CustomerDetailResponse detail = adminCustomerService.getCustomerDetail(customerId);

        assertEquals("Nguyễn Văn An", detail.fullName());
        assertEquals("GOLD", detail.customerTier());
        assertEquals(4L, detail.totalOrders());
        assertEquals(new BigDecimal("68500000"), detail.totalSpent());
    }

    @Test
    void testGetCustomerDetail_NotFound_ThrowsException() {
        Long customerId = 999L;
        when(adminCustomerRepository.findCustomerByIdWithStats(customerId)).thenReturn(Optional.empty());

        assertThrows(IllegalArgumentException.class, () -> {
            adminCustomerService.getCustomerDetail(customerId);
        });
    }

    @Test
    void testUpdateCustomerProfile_DuplicateEmail_ThrowsException() {
        Long customerId = 1L;
        UpdateCustomerRequest req = new UpdateCustomerRequest("Nguyễn Văn An", "0901234567", "other@gmail.com", "Hà Nội");

        when(adminCustomerRepository.findCustomerByIdWithStats(customerId)).thenReturn(Optional.of(Map.of(
                "id", customerId,
                "email", "an.nv@gmail.com"
        )));

        when(adminCustomerRepository.countByEmailExcludingCustomerId("other@gmail.com", customerId)).thenReturn(1);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> {
            adminCustomerService.updateCustomerProfile(customerId, req);
        });

        assertEquals("Email 'other@gmail.com' đã được sử dụng bởi khách hàng khác", ex.getMessage());
    }

    @Test
    void invalidPhoneOrEmailIsRejectedButEmptyPhoneIsAllowed() {
        when(adminCustomerRepository.findCustomerByIdWithStats(1L)).thenReturn(Optional.of(Map.of("id", 1L)));

        for (var req : java.util.List.of(new UpdateCustomerRequest("An", "abc", null, null),
                new UpdateCustomerRequest("An", "09012", null, null),
                new UpdateCustomerRequest("An", "0901234567", "abc", null))) {
            assertThrows(IllegalArgumentException.class, () -> adminCustomerService.updateCustomerProfile(1L, req));
        }
        verify(adminCustomerRepository, never()).updateCustomer(any(), any(), any(), any(), any());

        adminCustomerService.updateCustomerProfile(1L, new UpdateCustomerRequest("An", " ", null, null));
        verify(adminCustomerRepository).updateCustomer(1L, "An", null, null, null);
    }

    @Test
    void testUpdateCustomerProfile_Success() {
        Long customerId = 1L;
        UpdateCustomerRequest req = new UpdateCustomerRequest("Trần Văn Bình", "0988777666", "binh.tv@gmail.com", "Đà Nẵng");

        when(adminCustomerRepository.findCustomerByIdWithStats(customerId)).thenReturn(Optional.of(Map.of(
                "id", customerId,
                "email", "binh.old@gmail.com"
        )));

        when(adminCustomerRepository.countByEmailExcludingCustomerId("binh.tv@gmail.com", customerId)).thenReturn(0);

        adminCustomerService.updateCustomerProfile(customerId, req);

        verify(adminCustomerRepository).updateCustomer(customerId, "Trần Văn Bình", "0988777666", "binh.tv@gmail.com", "Đà Nẵng");
    }
}
