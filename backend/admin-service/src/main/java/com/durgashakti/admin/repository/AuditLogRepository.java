package com.durgashakti.admin.repository;

import com.durgashakti.common.entity.AuditLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface AuditLogRepository extends JpaRepository<AuditLog, UUID> {
    long countByActionIn(java.util.List<String> actions);
    long countByActionContainingIgnoreCase(String actionSub);

    // Paged in the database: the endpoint previously loaded every row (15k+) on each request.
    @org.springframework.data.jpa.repository.Query(
        "SELECT a FROM AuditLog a WHERE LOWER(a.action) LIKE :term OR LOWER(a.actorId) LIKE :term " +
        "OR LOWER(a.targetId) LIKE :term OR LOWER(a.targetType) LIKE :term")
    org.springframework.data.domain.Page<AuditLog> search(@org.springframework.data.repository.query.Param("term") String term,
                                                          org.springframework.data.domain.Pageable pageable);
}
