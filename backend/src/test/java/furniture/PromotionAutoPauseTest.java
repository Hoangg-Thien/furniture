package furniture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType;

import furniture.model.admin.promotion.ProgramResponse;
import furniture.repository.AdminProductRepository;
import furniture.repository.AdminPromotionRepository;
import furniture.service.AdminPromotionService;
import furniture.service.VoucherService;

// Chiến dịch hết hạn tự tạm ngưng, nhưng luôn còn ít nhất 1 chiến dịch kích hoạt.
class PromotionAutoPauseTest {

    @Test
    void expiredProgramsArePausedButOneActiveProgramRemains() {
        var db = new EmbeddedDatabaseBuilder().generateUniqueName(true).setType(EmbeddedDatabaseType.H2).build();
        try {
            var jdbc = new JdbcTemplate(db);
            jdbc.execute("CREATE TABLE promotion_programs (id BIGINT PRIMARY KEY, status VARCHAR, end_date TIMESTAMP)");
            var repository = new AdminPromotionRepository(jdbc);
            String statuses = "SELECT STRING_AGG(status, ',') WITHIN GROUP (ORDER BY id) FROM promotion_programs";

            // Còn chiến dịch 3 trong hạn: dừng hết 1 và 2, nháp 4 giữ nguyên.
            jdbc.execute("INSERT INTO promotion_programs VALUES "
                    + "(1, 'ACTIVE', DATEADD('DAY', -30, CURRENT_TIMESTAMP)), (2, 'ACTIVE', DATEADD('DAY', -2, CURRENT_TIMESTAMP)), "
                    + "(3, 'ACTIVE', DATEADD('DAY', 5, CURRENT_TIMESTAMP)), (4, 'DRAFT', DATEADD('DAY', -9, CURRENT_TIMESTAMP))");
            assertEquals(2, repository.pauseExpiredPrograms());
            assertEquals("INACTIVE,INACTIVE,ACTIVE,DRAFT", jdbc.queryForObject(statuses, String.class));

            // Tất cả đều hết hạn: giữ lại chiến dịch kết thúc muộn nhất (id 2).
            jdbc.execute("DELETE FROM promotion_programs");
            jdbc.execute("INSERT INTO promotion_programs VALUES "
                    + "(1, 'ACTIVE', DATEADD('DAY', -30, CURRENT_TIMESTAMP)), (2, 'ACTIVE', DATEADD('DAY', -2, CURRENT_TIMESTAMP)), "
                    + "(3, 'INACTIVE', DATEADD('DAY', -1, CURRENT_TIMESTAMP))");
            assertEquals(1, repository.pauseExpiredPrograms());
            assertEquals("INACTIVE,ACTIVE,INACTIVE", jdbc.queryForObject(statuses, String.class));
            assertEquals(0, repository.pauseExpiredPrograms());
        } finally {
            db.shutdown();
        }
    }

    @Test
    void expiredProgramCannotBeReactivated() {
        var repository = mock(AdminPromotionRepository.class);
        var service = new AdminPromotionService(repository, mock(AdminProductRepository.class), mock(VoucherService.class));
        LocalDateTime now = LocalDateTime.now();
        when(repository.existsById(1L)).thenReturn(true);
        when(repository.findById(1L)).thenReturn(new ProgramResponse(1L, "Cũ", null, now.minusDays(10), now.minusDays(1), "INACTIVE"));

        assertThrows(IllegalArgumentException.class, () -> service.updateProgramStatus(1L, "ACTIVE"));
        verify(repository, never()).updateProgramStatus(any(), any());

        service.getAllPrograms(null, null);
        verify(repository).pauseExpiredPrograms();
        assertEquals(List.of(), service.getAllPrograms(null, null));
    }
}
