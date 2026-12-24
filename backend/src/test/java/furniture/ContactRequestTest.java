package furniture;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabase;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import furniture.config.AdminAccessInterceptor;
import furniture.controller.AdminContactController;
import furniture.controller.ContactController;
import furniture.model.admin.AdminIdentity;
import furniture.model.contact.ContactRequestDto;
import furniture.model.contact.CreateContactRequest;
import furniture.model.contact.UpdateContactRequest;
import furniture.repository.ContactRequestRepository;
import furniture.service.AdminSessionService;
import furniture.service.ContactRequestService;

// Kiểm tra luồng gửi yêu cầu liên hệ, xử lý quản trị và phân quyền chỉ dành cho ADMIN.
class ContactRequestTest {

    private EmbeddedDatabase database;
    private JdbcTemplate jdbc;
    private ContactRequestService service;

    @BeforeEach
    void setup() {
        database = new EmbeddedDatabaseBuilder().setType(EmbeddedDatabaseType.H2)
                .setName("contact_" + java.util.UUID.randomUUID() + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE").build();
        jdbc = new JdbcTemplate(database);
        jdbc.execute("CREATE TABLE users (id BIGINT PRIMARY KEY, username VARCHAR(50))");
        jdbc.execute("INSERT INTO users (id, username) VALUES (1, 'admin01')");

        var migration = new ResourceDatabasePopulator(new ClassPathResource("contact_requests.sql"));
        migration.execute(database);
        migration.execute(database); // Đảm bảo migration chạy lại được nhiều lần.

        service = new ContactRequestService(new ContactRequestRepository(jdbc));
    }

    @AfterEach
    void teardown() {
        if (database != null) database.shutdown();
    }

    @Test
    void customerAndGuestCanSubmitAndAdminCanFilterAndResolve() {
        ContactRequestDto guest = service.submitContact(
                new CreateContactRequest("Nguyễn Văn A", "a@example.com", "0912345678", "Cần tư vấn mua 10 bộ bàn ăn"),
                null);
        assertNotNull(guest.id());
        assertNull(guest.customerId());
        assertEquals("PENDING", guest.status());

        AdminIdentity customer = new AdminIdentity(14L, null, "CUSTOMER", null, 25L);
        ContactRequestDto member = service.submitContact(
                new CreateContactRequest("Trần Thị B", "", "0988777666", "Hỏi tiến độ giao đơn"),
                customer);
        assertEquals(25L, member.customerId());
        assertNull(member.email());

        Map<String, Long> counts = service.getCounts();
        assertEquals(2L, counts.get("ALL"));
        assertEquals(2L, counts.get("PENDING"));
        assertEquals(0L, counts.get("RESOLVED"));

        ContactRequestDto updated = service.updateContact(
                guest.id(),
                new UpdateContactRequest("RESOLVED", "Đã gọi báo giá và gửi hợp đồng"),
                1L);
        assertEquals("RESOLVED", updated.status());
        assertEquals("Đã gọi báo giá và gửi hợp đồng", updated.adminNote());
        assertEquals("admin01", updated.handledByUsername());
        assertNotNull(updated.handledAt());

        List<ContactRequestDto> pendingOnly = service.getContacts("PENDING", null, 50, null);
        assertEquals(1, pendingOnly.size());
        assertEquals(member.id(), pendingOnly.get(0).id());

        List<ContactRequestDto> searched = service.getContacts("ALL", "bàn ăn", 50, null);
        assertEquals(1, searched.size());
        assertEquals(guest.id(), searched.get(0).id());
    }

    @Test
    void rejectsInvalidContactInput() {
        assertThrows(IllegalArgumentException.class, () ->
                service.submitContact(new CreateContactRequest("", "a@b.com", "0912345678", "Xin chào"), null));
        assertThrows(IllegalArgumentException.class, () ->
                service.submitContact(new CreateContactRequest("Khách", "a@b.com", "123", "Xin chào"), null));
        assertThrows(IllegalArgumentException.class, () ->
                service.submitContact(new CreateContactRequest("Khách", "khong-phai-email", "0912345678", "Xin chào"), null));
        assertThrows(IllegalArgumentException.class, () ->
                service.submitContact(new CreateContactRequest("Khách", "a@b.com", "0912345678", "   "), null));
    }

    @Test
    void adminContactEndpointsAreRestrictedToAdminOnlyWhilePublicPostWorks() throws Exception {
        var sessions = mock(AdminSessionService.class);
        when(sessions.authenticate("Bearer admin")).thenReturn(new AdminIdentity(1L, null, "ADMIN", null, null));
        when(sessions.authenticate("Bearer sales")).thenReturn(new AdminIdentity(2L, 2L, "STAFF", "SALES", null));
        when(sessions.authenticate("Bearer warehouse")).thenReturn(new AdminIdentity(3L, 3L, "STAFF", "WAREHOUSE", null));
        when(sessions.authenticate("Bearer content")).thenReturn(new AdminIdentity(4L, 4L, "STAFF", "CONTENT", null));
        when(sessions.authenticate("Bearer customer")).thenReturn(new AdminIdentity(5L, null, "CUSTOMER", null, 25L));

        var mvc = MockMvcBuilders.standaloneSetup(
                        new ContactController(service, sessions),
                        new AdminContactController(service))
                .addInterceptors(new AdminAccessInterceptor(sessions, jdbc))
                .build();

        // Khách vãng lai gửi liên hệ công khai -> 201 Created
        mvc.perform(post("/api/contacts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\"Khách vãng lai\",\"phone\":\"0912345678\",\"message\":\"Cần tư vấn sofa\"}"))
                .andExpect(status().isCreated());

        // Khách đăng nhập gửi và xem danh sách liên hệ của chính mình qua /api/contacts/my
        mvc.perform(post("/api/contacts").header("Authorization", "Bearer customer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\"Khách hàng 25\",\"phone\":\"0912345679\",\"message\":\"Hỏi giao hàng\"}"))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/contacts/my")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/contacts/my").header("Authorization", "Bearer customer")).andExpect(status().isOk());
        mvc.perform(get("/api/contacts/my").header("Authorization", "Bearer admin")).andExpect(status().isForbidden());

        // Chỉ ADMIN mới truy cập được /api/admin/contacts*
        mvc.perform(get("/api/admin/contacts").header("Authorization", "Bearer admin")).andExpect(status().isOk());
        mvc.perform(get("/api/admin/contacts/counts").header("Authorization", "Bearer admin")).andExpect(status().isOk());
        mvc.perform(put("/api/admin/contacts/1").header("Authorization", "Bearer admin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"IN_PROGRESS\",\"adminNote\":\"Đang gọi khách\"}"))
                .andExpect(status().isOk());

        for (String token : List.of("Bearer sales", "Bearer warehouse", "Bearer content", "Bearer customer")) {
            mvc.perform(get("/api/admin/contacts").header("Authorization", token)).andExpect(status().isForbidden());
            mvc.perform(get("/api/admin/contacts/counts").header("Authorization", token)).andExpect(status().isForbidden());
            mvc.perform(put("/api/admin/contacts/1").header("Authorization", token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"status\":\"RESOLVED\"}"))
                    .andExpect(status().isForbidden());
        }
    }
}
